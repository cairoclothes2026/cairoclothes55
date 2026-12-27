import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

// Use the actual anonymous Supabase client and readers with a local HTTP fixture.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next('next/server.js', context);
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    if (context.parentURL?.startsWith(new URL('../lib/', import.meta.url).href) && id.startsWith('./')) return next(id + '.ts', context);
    return next(id, context);
  },
});
const { publicRead, getStoreCatalog, getPublicCatalog, warmDiscovery } = await import('../lib/catalog-server.ts');
hooks.deregister();

const env = process.env;
process.env = { ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://catalog.invalid',
  NEXT_PUBLIC_SITE_URL: 'https://shop.example', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'anonymous' };
after(() => { process.env = env; });

const id = '01000000-0000-4000-8000-000000000001';
const store = { id: 'shop', slug: 'my-shop', area_id: 'district', name_en: 'Small Shop',
  areas: { id: 'district', name_en: 'District' } };
const product = { id, name_en: 'Shirt', price_egp: 300, category: 'men', images: [], store_id: store.id };
const discovery = { rows: [], stores: [], cursor: null, badges: [], total: 0 };

function fixture(t, respond) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const table = url.pathname.split('/').at(-1);
    requests.push({ table, query: url.searchParams, request });
    return respond(table);
  });
  return requests;
}

test('detail reads embed RLS-visible parent records and reduce product/store lookups to one/three', async t => {
  const data = { products: [{ ...product, stores: store }], stores: [store], coupons: [] };
  const requests = fixture(t, table => Response.json(data[table], { headers: { 'Content-Range': '0-0/1' } }));
  const detail = await getPublicCatalog(id);
  assert.deepEqual(requests.map(r => r.table), ['products']);
  assert.equal(detail.products[0].en, 'Shirt');
  assert.equal(detail.stores[0].en, 'Small Shop');
  assert.equal(detail.areas[0].en, 'District');
  const { query, request } = requests[0];
  assert.match(query.get('select'), /stores!inner\(.*areas\(id,name_ar,name_en\)\)$/);
  assert.equal(query.get('active'), 'eq.true');
  assert.equal(query.get('stores.status'), 'eq.active');
  assert.equal(query.get('stores.areas.active'), 'eq.true');
  assert.equal(request.credentials, 'omit');
  assert.equal(request.redirect, 'manual');
  assert.equal(request.headers.get('apikey'), 'anonymous');

  requests.length = 0;
  data.products = [product];
  const shop = await getStoreCatalog(store.slug);
  assert.deepEqual(requests.map(r => r.table).sort(), ['coupons', 'products', 'stores']);
  assert.equal(requests.find(r => r.table === 'stores').query.get('areas.active'), 'eq.true');
  assert.equal(shop.products.length, 1);
  assert.deepEqual(shop.areas, detail.areas);
});

test('inactive areas remain optional, and missing or mismatched shops never expose a product', async t => {
  let shop = { ...store, areas: null };
  const requests = fixture(t, () => Response.json([{ ...product, stores: shop }]));
  assert.deepEqual((await getPublicCatalog(id)).areas, []);
  assert.equal((await getPublicCatalog(id)).products.length, 1);
  for (shop of [null, { ...store, id: 'other' }]) {
    assert.deepEqual((await getPublicCatalog(id)).products, []);
  }
  assert.equal(requests.length, 4);
});

test('three transient failures pause only that public endpoint, then one probe permits recovery', async t => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(console, 'warn', () => {});
  const probe = Promise.withResolvers();
  let recovering = false;
  const requests = fixture(t, table => {
    if (table === 'products') return Response.json([]);
    if (recovering) return probe.promise;
    return new Response(null, { status: 503 });
  });
  for (let i = 0; i < 5; i++) assert.equal(await warmDiscovery(), null);
  assert.equal(requests.length, 3);
  assert.deepEqual((await getPublicCatalog(id)).products, []);
  assert.equal(requests.at(-1).table, 'products');
  now += 2001;
  recovering = true;
  const first = warmDiscovery();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await warmDiscovery(), null);
  probe.resolve(Response.json(discovery));
  assert.equal((await first).discovery.total, 0);
  assert.equal(requests.length, 5);
});

test('a revision outage bypasses the cache without blocking catalog reads or using stale rows', async t => {
  const old = globalThis.caches;
  t.after(() => { if (old === undefined) delete globalThis.caches; else globalThis.caches = old; });
  let hits = 0;
  globalThis.caches = { async open() { return { async match() { hits++; } }; } };
  let revisionUp = false;
  let now = 20000;
  t.mock.method(Date, 'now', () => now);
  const requests = fixture(t, table => {
    if (table === 'catalog_cache_revision') {
      return revisionUp ? Response.json('b'.repeat(32)) : new Response(null, { status: 503 });
    }
    return Response.json(discovery);
  });
  for (let i = 0; i < 5; i++) assert.equal((await warmDiscovery()).discovery.total, 0);
  assert.equal(requests.filter(r => r.table === 'catalog_cache_revision').length, 3);
  assert.equal(requests.filter(r => r.table === 'cc_discovery_page').length, 5);
  assert.equal(hits, 0);
  revisionUp = true;
  now += 2001;
  assert.equal((await warmDiscovery()).discovery.total, 0);
  assert.equal(hits, 1);
});

test('malformed request errors do not trip the public outage guard', async t => {
  t.mock.method(console, 'warn', () => {});
  const requests = fixture(t, () => new Response(null, { status: 400 }));
  for (let i = 0; i < 5; i++) {
    assert.equal(await publicRead('paged:bad', async db => {
      const { error } = await db.rpc('catalog_page', {});
      if (error) throw Error('invalid_input');
    }), null);
  }
  assert.equal(requests.length, 5);
});
