// Run with node scripts/catalog-load.mjs. No credentials, sockets or production data.
// Times measure single-process JavaScript and mock responses, not network or SQL.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { readVersionedCatalog } from '../lib/catalog-cache.ts';
import { emptyAttributes } from '../lib/garment-attributes.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    const local = context.parentURL?.match(/\/lib\/(catalog-reader|discovery-results|discovery-filter)\.ts$/);
    return next(local && id.startsWith('./') ? id + '.ts' : id, context);
  },
});
const { readCatalog, readDiscoveryPage } = await import('../lib/catalog-reader.ts');
const { searchCatalog } = await import('../lib/discovery-results.ts');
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
  let online = true;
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
        if (!online) throw new TypeError('offline fixture');
        const { p_after: cursor, p_filters: f } = JSON.parse(init.body);
        const filtered = rows.filter(item =>
          (!f.category || item.category === f.category) &&
          (!f.size || item.sizes.includes(f.size)) &&
          (!f.onlyAvailable || item.available) &&
          (f.maxPrice === undefined || item.price_egp <= f.maxPrice) &&
          (!f.ids || f.ids.includes(item.id)) &&
          (!f.query || (item.name_ar + ' ' + item.name_en).toLowerCase().includes(f.query.toLowerCase())));
        const start = cursor ? filtered.findIndex(item => item.id === cursor[5]) + 1 : 0;
        if (cursor) assert.ok(start > 0);
        const cards = filtered.slice(start, start + 20);
        const shops = new Set(cards.map(item => item.store_id));
        const body = JSON.stringify({
          rows: cards, total: filtered.length, badges: [], categories: [...new Set(rows.map(item => item.category))], sizes: ['S', 'M', 'L'],
          stores: Array.from(shops, id => ({ id, slug: id, area_id: 'test' })),
          areas: [{ id: 'test', name_ar: 'اختبار', name_en: 'Test' }],
          cursor: start + cards.length < filtered.length ? [0, 0, 0, '0', '0', cards.at(-1).id] : null,
        });
        // Increment synchronously so concurrent requests never overwrite older totals.
        counts.responseBytes += Buffer.byteLength(body);
        return new Response(body, { headers: { 'Content-Type': 'application/json' } });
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
  return { db, rows, counts, cache, revision, update, setOnline(value) { online = value; } };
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

// Cross-check a simple mocked RPC against the site's independent in-memory filters.
// Cursor semantics and real SQL are also exercised in the separate PGlite suite.
async function mixedWave(clients) {
  const f = fixture(1000);
  const products = f.rows.map((row, i) => {
    row.category = ['men', 'women', 'kids'][i % 3];
    row.price_egp = 550 + (i % 13) * 10;
    row.sizes = i % 2 ? ['M', 'L'] : ['S', 'M'];
    row.available = i % 7 !== 2;
    if (i % 5 === 1) {
      row.name_ar = 'جاكيت ' + i;
      row.name_en = 'Jacket ' + i;
    }
    return { id: row.id, storeId: row.store_id, category: row.category, ar: row.name_ar, en: row.name_en,
      price: row.price_egp, sizes: row.sizes, available: row.available, discountPercent: 0 };
  });
  const stores = new Map([0, 1, 2].map(i => ['shop-' + i, { ar: 'محل', en: 'Shop' }]));
  const routes = [
    { query: 'جاكيت' }, { query: 'shirt', category: 'men', onlyAvailable: true },
    { category: 'women', size: 'L', maxPrice: 610 }, { category: 'kids', onlyAvailable: true },
    { ids: ['item-1', 'item-301', 'item-997'] }, { query: 'غيرموجود' },
  ].map(filters => {
    const expected = filters.ids ?? searchCatalog(products, { stores, areas: new Map() }, {
      query: '', attributes: emptyAttributes, order: 'featured', ...filters,
    }).visible.map(p => p.id);
    return { filters, expected };
  });
  const times = await Promise.all(Array.from({ length: clients }, async (_, i) => {
    const { filters, expected } = routes[i % routes.length];
    const started = performance.now();
    const first = await readDiscoveryPage(f.db, filters);
    assert.equal(first.discovery.total, expected.length);
    assert.equal(Boolean(first.discovery.after), expected.length > 20);
    const ids = first.products.map(p => p.id);
    const loadMore = first.discovery.after && i % 4 !== 0;
    if (loadMore) {
      const next = await readDiscoveryPage(f.db, filters, first.discovery.after);
      ids.push(...next.products.map(p => p.id));
    }
    assert.deepEqual(ids, expected.slice(0, loadMore ? 40 : 20));
    return performance.now() - started;
  }));
  assert(f.counts.pageRPC > clients && f.counts.pageRPC < clients * 2);
  assert(f.counts.responseBytes >= f.counts.pageRPC * 1000);
  const p95ms = Number(times.sort((a,b) => a-b)[Math.ceil(.95 * clients) - 1].toFixed(2));
  return { clients, p95ms, requests: f.counts.pageRPC, responseBytes: f.counts.responseBytes };
}

async function reconnect() {
  const f = fixture(1000);
  const read = () => readDiscoveryPage(f.db, { category: 'men' });
  const before = await read();
  assert.equal(before.products[0].price, 550);
  f.setOnline(false);
  const attempts = Array.from({ length: 100 }, () => assert.rejects(read(), /discovery_unavailable/));
  f.update();
  await Promise.all(attempts);
  f.setOnline(true);
  const restored = await Promise.all(Array.from({ length: 100 }, read));
  for (const data of restored) {
    assert.equal(data.products[0].price, 560);
    assert.equal(data.products[0].available, false);
  }
  assert.equal(f.counts.pageRPC, 201);
  return { offlineFailures: attempts.length, recovered: restored.length, requests: f.counts.pageRPC };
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
  const mixed = [];
  for (const clients of [100, 500, 1000]) mixed.push(await mixedWave(clients));
  console.log(JSON.stringify({ mode: 'in-process simulation, mock RPC and cache', budgets, waves, mixed,
    reconnect: await reconnect() }, null, 2));
} finally {
  globalThis.fetch = originalFetch;
}
