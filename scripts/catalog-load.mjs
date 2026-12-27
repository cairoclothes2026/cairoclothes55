// Run with node scripts/catalog-load.mjs. No credentials, sockets or production data.
// Times measure single-process JavaScript and mock responses, not network or SQL.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { readVersionedCatalog } from '../lib/catalog-cache.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    return next(context.parentURL?.endsWith('/lib/catalog-reader.ts') && id.startsWith('./') ? id + '.ts' : id, context);
  },
});
const { readCatalog, readDiscoveryPage } = await import('../lib/catalog-reader.ts');
hooks.deregister();

function fixture(size) {
  const rows = Array.from({ length: size }, (_, i) => ({
    id: 'item-' + i, store_id: 'shop-' + (i % 3), category: 'men',
    price_egp: 550, available: true, name_ar: 'قميص ' + i, name_en: 'Shirt ' + i,
    sizes: ['S', 'M', 'L'], images: ['/test-' + i + '.webp'],
  }));
  const counts = { pageRPC: 0, revisionRPC: 0, hits: 0, writes: 0, responseBytes: 0 };
  const entries = new Map();
  let stamp = 'a'.repeat(32);
  const db = createClient('https://catalog.invalid', 'mock-public', {
    accessToken: async () => null,
    db: { retry: false },
    global: {
      async fetch(input, init) {
        const { pathname, hostname } = new URL(input);
        assert.equal(hostname, 'catalog.invalid');
        if (pathname === '/rest/v1/rpc/catalog_cache_revision') {
          counts.revisionRPC++;
          return Response.json(stamp);
        }
        assert.equal(pathname, '/rest/v1/rpc/cc_discovery_page');
        counts.pageRPC++;
        const { p_after: cursor } = JSON.parse(init.body);
        const start = cursor ? rows.findIndex(item => item.id === cursor[5]) + 1 : 0;
        if (cursor) assert.ok(start > 0);
        const cards = rows.slice(start, start + 20);
        const shops = new Set(cards.map(item => item.store_id));
        const response = Response.json({
          rows: cards, total: size, badges: [], categories: ['men'], sizes: ['S', 'M', 'L'],
          stores: Array.from(shops, id => ({ id, slug: id, area_id: 'test' })),
          areas: [{ id: 'test', name_ar: 'اختبار', name_en: 'Test' }],
          cursor: start + cards.length < size ? [0, 0, 0, '0', '0', cards.at(-1).id] : null,
        });
        counts.responseBytes += (await response.clone().arrayBuffer()).byteLength;
        return response;
      },
    },
  });
  const cache = {
    async open() { return cache; },
    async match(url) {
      const hit = entries.get(url);
      if (!hit) return;
      counts.hits++;
      return new Response(hit.text, { headers: hit.headers });
    },
    async put(url, response) {
      counts.writes++;
      entries.set(url, { text: await response.text(), headers: response.headers });
    },
  };
  async function revision() {
    const { data, error } = await db.rpc('catalog_cache_revision', {}, { get: true });
    assert.equal(error, null);
    return data;
  }
  function update() {
    stamp = 'b'.repeat(32);
    rows[0].price_egp = 560;
    rows[0].available = false;
  }
  return { db, rows, counts, cache, revision, update };
}

async function measureBudget(size) {
  const { db, counts, rows } = fixture(size);
  let page = await readCatalog(db, 'discovery');
  assert.equal(counts.pageRPC, 1);
  const firstPageBytes = counts.responseBytes;
  const ids = page.products.map(item => item.id);
  while (page.discovery.after) {
    assert.ok(counts.pageRPC < Math.ceil(size / 20), 'unexpected extra RPC');
    page = await readDiscoveryPage(db, {}, page.discovery.after);
    ids.push(...page.products.map(item => item.id));
  }
  assert.deepEqual(ids, rows.map(item => item.id));
  assert.equal(counts.pageRPC, Math.ceil(size / 20));
  if (size > 20) assert.ok(counts.responseBytes > firstPageBytes);
  return { size, firstPageRPC: 1, allPagesRPC: counts.pageRPC, firstPageBytes, allPagesBytes: counts.responseBytes };
}

// Each wave starts all requests together. Include deferred revision checks in
// RPC counts but exclude cache writes from the per-request response timer.
async function wave(f, stage, clients) {
  for (const key of Object.keys(f.counts)) f.counts[key] = 0;
  const jobs = [];
  const times = await Promise.all(Array.from({ length: clients }, async () => {
    const start = performance.now();
    const data = await readVersionedCatalog('catalog:discovery-v2', f.revision,
      () => readCatalog(f.db, 'discovery'), () => true, f.cache,
      'https://shop.invalid', job => jobs.push(job));
    const elapsed = performance.now() - start;
    assert.equal(data.discovery.total, f.rows.length);
    assert.equal(data.products.length, Math.min(f.rows.length, 20));
    assert.equal(data.products[0].price, f.rows[0].price_egp);
    assert.equal(data.products[0].available, f.rows[0].available);
    return elapsed;
  }));
  await Promise.all(jobs);
  const { pageRPC, revisionRPC, hits, writes } = f.counts;
  const warm = stage === 'warm' || stage === 'refilled';
  assert.equal(hits, warm ? clients : 0);
  assert.equal(revisionRPC, clients + writes);
  assert.equal(pageRPC, writes);
  if (warm) assert.equal(pageRPC, 0);
  else assert.ok(pageRPC >= 1 && pageRPC <= clients);
  times.sort((a, b) => a - b);
  const p95ms = Number(times[Math.ceil(.95 * clients) - 1].toFixed(2));
  return { stage, clients, p95ms, hits, pageRPC, revisionRPC, writes };
}

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = () => assert.fail('outbound requests are prohibited');
  const budgets = [];
  for (const size of [1, 20, 101, 1000]) budgets.push(await measureBudget(size));
  const waves = [];
  for (const clients of [1, 10, 50, 100, 250, 500, 1000]) {
    const f = fixture(101);
    waves.push(await wave(f, 'cold', clients));
    waves.push(await wave(f, 'warm', clients));
    f.update();
    waves.push(await wave(f, 'invalidated', clients));
    waves.push(await wave(f, 'refilled', clients));
  }
  console.log(JSON.stringify({ mode: 'in-process simulation, mock RPC and cache', budgets, waves }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
}
