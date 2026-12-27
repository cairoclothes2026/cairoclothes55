import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';

const hooks = registerHooks({
  resolve(id, context, next) {
    const local = /\/lib\/catalog-(reader|recovery)\.ts$/.test(context.parentURL);
    return next(local && id.startsWith('./') ? id + '.ts' : id, context);
  },
});
const { readCatalog } = await import('../lib/catalog-reader.ts');
const { recoverCatalog } = await import('../lib/catalog-recovery.ts');
hooks.deregister();

// Offline PostgREST fixture. Count UTF-8 JSON bytes, excluding headers and compression.
function fixture(onRead = () => {}) {
  const shops = Array.from({ length: 100 }, (_, n) => ({ id: String(n), slug: 'shop-' + n, area_id: 'cairo' }));
  const tables = {
    stores: [...shops, { id: 'empty', slug: 'no-pieces', area_id: 'cairo' }],
    areas: [{ id: 'cairo', name_ar: 'القاهرة', name_en: 'Cairo' }],
    products: Array.from({ length: 1000 }, (_, n) => ({
      id: 'p' + n, name_ar: 'قطعة ' + n, name_en: 'Item ' + n, store_id: String(n % shops.length),
      price_egp: 500, sizes: ['S', 'M'], images: ['/product-' + n + '.webp'], available: true,
    })),
    coupons: shops.map(shop => ({ id: shop.id, store_id: shop.id, code: 'OFFER-' + shop.id })),
  };
  const calls = [];
  const db = createClient('https://catalog.invalid', 'public-test-key', {
    accessToken: async () => null,
    db: { retry: false },
    global: {
      async fetch(url, init) {
        const { hostname, pathname, searchParams: query } = new URL(url);
        assert.equal(hostname, 'catalog.invalid');
        const table = pathname.split('/').at(-1);
        const rows = tables[table].filter(row => ['slug', 'id', 'store_id'].every(field =>
          !query.has(field) || query.get(field) === 'eq.' + row[field]));
        const offset = Number(query.get('offset') || 0);
        const page = rows.slice(offset, offset + Number(query.get('limit') || 500));
        const body = JSON.stringify(page);
        calls.push({ table, query, signal: init.signal, bytes: Buffer.byteLength(body) });
        if (onRead(table) === 'offline') return Response.json({ message: 'offline' }, { status: 503 });
        return new Response(body, { headers: { 'content-type': 'application/json',
          'content-range': (page.length ? offset + '-' + (offset + page.length - 1) : '*') + '/' + rows.length } });
      },
    },
  });
  return { calls, db, bytes: () => calls.reduce((n, item) => n + item.bytes, 0) };
}

function recover(db, slug, signal = new AbortController().signal) {
  return recoverCatalog('store:' + slug, signal, () => db);
}

test('store recovery reads only the active shop, its area, products and coupons', async t => {
  const before = fixture(), after = fixture();
  const all = await readCatalog(before.db, 'all');
  const shop = await recover(after.db, 'shop-3');
  assert.equal(all.products.length, 1000);
  assert.deepEqual(shop.products, all.products.filter(item => item.storeId === '3'));
  assert.deepEqual(shop.stores, all.stores.filter(item => item.id === '3'));
  assert.equal(shop.stores[0].offer.code, 'OFFER-3');
  assert.equal(shop.source, 'database');
  assert.equal(after.calls.length, 4);
  const query = name => after.calls.find(call => call.table === name).query;
  assert.equal(query('stores').get('slug'), 'eq.shop-3');
  assert.equal(query('stores').get('status'), 'eq.active');
  assert.equal(query('areas').get('id'), 'eq.cairo');
  for (const table of ['products', 'coupons']) assert.equal(query(table).get('store_id'), 'eq.3');
  assert.ok(after.bytes() < before.bytes() / 10);
  t.diagnostic('Mock reads and bytes ' + JSON.stringify({
    full: [before.calls.length, before.bytes()], scoped: [after.calls.length, after.bytes()],
  }));
});

test('failed store request retries without demo data and distinguishes no shop from no products', async () => {
  let offline = true;
  const { db } = fixture(table => offline && table === 'products' ? 'offline' : undefined);
  await assert.rejects(recover(db, 'shop-1'), /catalog_unavailable/);
  offline = false;
  assert.equal((await recover(db, 'shop-1')).products.length, 10);
  const missing = await recover(db, 'missing');
  const empty = await recover(db, 'no-pieces');
  assert.equal(missing.stores.length, 0);
  assert.equal(empty.stores[0].slug, 'no-pieces');
  assert.deepEqual(empty.products, []);
});

test('switching stores cancels orphaned work and never joins requests across slugs', async () => {
  const controller = new AbortController();
  const { db, calls } = fixture(table => {
    if (table === 'stores' && !controller.signal.aborted) controller.abort();
  });
  const stale = recover(db, 'shop-1', controller.signal);
  const next = recover(db, 'shop-2');
  await assert.rejects(stale, { name: 'AbortError' });
  assert.equal((await next).stores[0].slug, 'shop-2');
  assert.ok(calls[0].signal.aborted);
  assert.equal(calls.length, 5);
  assert.ok(!calls.some(call => call.query.get('store_id') === 'eq.1'));
});
