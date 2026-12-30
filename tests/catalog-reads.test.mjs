import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { sharePublicRead } from '../lib/catalog-pending.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    return next(context.parentURL?.endsWith('/lib/catalog-reader.ts') && id.startsWith('./') ? id + '.ts' : id, context);
  },
});
const { readAreaCatalog, readCatalog, readDiscoveryPage, readStore } = await import('../lib/catalog-reader.ts');
hooks.deregister();

const rows = Array.from({ length: 41 }, (_, i) => ({
  id: 'p' + (i + 10), store_id: i % 2 ? 'b' : 'a', category: i % 2 ? 'kids' : 'men',
  created_at: '2026-02-01T00:00:00+00:00', price_egp: '199.99', name_en: 'Piece ' + i,
  description_en: 'Only needed on detail pages', available: true, images: ['image'], sizes: ['S'],
}));
const fixtures = {
  areas: [
    { id: 'area', name_ar: 'مدينة نصر', name_en: 'Nasr City' },
    { id: 'empty', name_ar: 'الزمالك', name_en: 'Zamalek' },
  ],
  stores: ['a', 'b', 'unrelated'].map(id => ({ id, slug: 'shop-' + id, area_id: 'area', phone: '+201000000001', whatsapp: id === 'a' ? '201000000002' : null })),
  coupons: [{ id: 'c', product_id: 'p10', store_id: 'a', discount_percent: 25, code: 'OFFER', title_en: 'Sale' }],
};

function reader({ onRead = () => {}, includeBadges = false, products = rows } = {}) {
  const requests = [];
  const db = createClient('https://catalog.invalid', 'public-test-key', {
    accessToken: async () => null,
    db: { retry: false },
    global: {
      async fetch(input, init) {
        const { pathname, searchParams: query } = new URL(input);
        const table = pathname.split('/').at(-1);
        requests.push({ table, query, signal: init.signal });
        onRead(table);
        if (table === 'cc_discovery_page') {
          const { p_after } = JSON.parse(init.body);
          const start = p_after ? products.findIndex(row => row.id === p_after[5]) + 1 : 0;
          const cards = products.slice(start, start + 20).map(row => {
            const copy = { ...row };
            delete copy.description_en;
            return copy;
          });
          const stores = fixtures.stores.filter(s => cards.some(p => p.store_id === s.id));
          const cursor = start + cards.length < products.length ? [0, 0, 0, '0', '0', cards.at(-1).id] : null;
          const badges = includeBadges ? fixtures.coupons.filter(c => cards.some(p => p.id === c.product_id)) : undefined;
          return Response.json({ rows: cards, stores, areas: fixtures.areas, cursor, total: products.length, badges,
            sizes: ['S', 'XXXXXL'], categories: ['men', 'kids'], publishedAreas: ['area'] });
        }
        let data = table === 'products' ? products : fixtures[table];
        if (query.has('product_id')) {
          const ids = new Set(query.get('product_id').slice(4, -1).split(','));
          data = data.filter(row => ids.has(row.product_id));
        }
        for (const key of ['id', 'category', 'slug', 'store_id']) {
          if (query.has(key)) data = data.filter(row => 'eq.' + row[key] === query.get(key));
        }
        if (query.has('or')) {
          const cursor = query.get('or').match(/id\.gt\.(p\d+)/)[1];
          data = data.filter(row => row.id > cursor);
        }
        const fields = query.get('select').split(',');
        const count = data.length;
        const offset = Number(query.get('offset') || 0);
        const page = data.slice(offset, offset + Number(query.get('limit') || 500))
          .map(row => Object.fromEntries(fields.map(key => [key, row[key]])));
        return Response.json(page, { headers: { 'Content-Range': '0-' + (page.length - 1) + '/' + count } });
      },
    },
  });
  return { db, requests };
}

test('store pickers list the same active areas as discovery even without inventory', async () => {
  const { db, requests } = reader();
  const picker = await readAreaCatalog(db);
  assert.deepEqual(requests.map(r => r.table), ['areas']);
  assert.equal(requests[0].query.get('active'), 'eq.true');
  assert.equal(requests[0].query.get('order'), 'name_en.asc,id.asc');
  assert.deepEqual(picker.areas, (await readCatalog(db, 'discovery')).areas);
  assert.deepEqual(picker.areas[1], { id: 'empty', ar: 'الزمالك', en: 'Zamalek' });
});

test('discovery keeps the offer badge, tie-break cursor and distinct phone without downloading detail copy', async () => {
  const { db, requests } = reader();
  const first = await readCatalog(db, 'discovery');
  assert.equal(first.products.length, 20);
  assert.equal(first.products[0].offer, 25);
  assert.equal(first.stores[0].whatsapp, '+201000000002');
  assert.equal(first.stores[0].phone, '+201000000001');
  assert.deepEqual(first.stores.map(s => s.id), ['a', 'b']);
  assert.equal(first.discovery.after[5], 'p29');
  assert.equal(first.discovery.total, 41);
  assert.deepEqual(first.discovery.sizes, ['S', 'XXXXXL']);
  const second = await readDiscoveryPage(db, {}, first.discovery.after);
  assert.equal(second.discovery.after[5], 'p49');
  const end = await readDiscoveryPage(db, {}, second.discovery.after);
  assert.equal(end.discovery.after, undefined);
  assert.ok([...second.products, ...end.products].every(p => p.offer === undefined));
  const all = [...first.products, ...second.products, ...end.products];
  assert.deepEqual(all.map(p => p.id), rows.map(p => p.id));
  assert.ok(all.every(p => !p.descriptionEn));
  // During a rolling migration, one batched IN lookup covers each discovery page.
  const badges = requests.filter(r => r.table === 'coupons');
  assert.deepEqual(badges.map(r => r.query.get('product_id')), [first, second, end].map(page =>
    'in.(' + page.products.map(p => p.id).join(',') + ')'));
  assert.equal(requests.length, 6);
  for (const { table, query } of requests) {
    assert.ok(table === 'cc_discovery_page' || table === 'coupons');
    if (table === 'coupons') assert.equal(query.get('select'), 'id,store_id,product_id,discount_percent');
  }
});

test('inline offer badges need only a single page read, including when no offers exist', async () => {
  const { db, requests } = reader({ includeBadges: true });
  const first = await readCatalog(db, 'discovery');
  assert.equal(first.products[0].offer, 25);
  const second = await readDiscoveryPage(db, {}, first.discovery.after);
  assert.ok(second.products.every(p => p.offer === undefined));
  assert.deepEqual(requests.map(r => r.table), ['cc_discovery_page', 'cc_discovery_page']);
});

test('public shop grids read related rows once and products in batches, never per card', async () => {
  for (const size of [1, 500, 501, 1001]) {
    const products = Array.from({ length: size }, (_, i) => ({ ...rows[0], id: 'p' + (10 + i) }));
    const { db, requests } = reader({ products });
    const page = await readStore(db, 'shop-a', undefined, 'cards');
    assert.deepEqual(page.products.map(p => p.id), products.map(p => p.id));
    assert.equal(page.stores[0].products, size);
    assert.equal(page.products[0].offer, 25);
    assert.ok(page.products.every(p => !p.descriptionEn));
    assert.deepEqual(requests.filter(r => r.table !== 'products').map(r => r.table).sort(),
      ['areas', 'coupons', 'stores']);
    const batches = requests.filter(r => r.table === 'products');
    assert.equal(batches.length, Math.ceil(size / 500));
    for (const [i, { query }] of batches.entries()) {
      assert.equal(query.get('store_id'), 'eq.a');
      assert.equal(Number(query.get('offset')), i * 500);
      assert.equal(query.get('limit'), '500');
    }
  }
});

test('category and store reads scope database requests and preserve detail-page data', async () => {
  const { db, requests } = reader();
  const category = await readCatalog(db, 'kids');
  assert.equal(category.products.length, 20);
  assert.equal(requests.find(r => r.table === 'products').query.get('category'), 'eq.kids');
  assert.ok(!requests.some(r => r.table === 'coupons'));
  requests.length = 0;
  const store = await readStore(db, 'shop-a');
  assert.equal(store.stores.length, 1);
  assert.equal(store.stores[0].products, 21);
  assert.equal(store.stores[0].offer.code, 'OFFER');
  assert.equal(store.products[0].descriptionEn, rows[0].description_en);
  for (const { table, query } of requests) {
    if (['products', 'coupons'].includes(table)) assert.equal(query.get('store_id'), 'eq.a');
  }
  requests.length = 0;
  assert.deepEqual((await readStore(db, 'missing')).stores, []);
  assert.equal(requests.length, 1);
});

test('an aborted initial load cancels all queries, even the optional coupon lookup', async () => {
  const controller = new AbortController();
  const { db, requests } = reader({ onRead(table) { if (table === 'coupons') controller.abort(); } });
  await assert.rejects(readCatalog(db, 'discovery', controller.signal), { name: 'AbortError' });
  assert.equal(requests.length, 2);
  assert.ok(requests.every(request => request.signal.aborted));
});

test('sharing only lasts while requests overlap, and cancelling one reader leaves the other alive', async () => {
  const controllers = [new AbortController(), new AbortController()];
  const deferred = Promise.withResolvers();
  const calls = [];
  const start = signal => { calls.push(signal); return deferred.promise; };
  const [one, two] = controllers.map(c => sharePublicRead('discovery', c.signal, start));
  controllers[0].abort();
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].aborted, false);
  deferred.resolve('loaded');
  await assert.rejects(one, { name: 'AbortError' });
  assert.equal(await two, 'loaded');
  await sharePublicRead('discovery', controllers[1].signal, start);
  assert.equal(calls.length, 2);
});

test('last cancellation stops orphaned work and a failed request can be retried', async () => {
  const c = new AbortController();
  let active;
  const orphan = sharePublicRead('all', c.signal, signal => {
    active = signal;
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  c.abort();
  await assert.rejects(orphan, { name: 'AbortError' });
  assert.ok(active.aborted);
  const retry = new AbortController();
  await assert.rejects(sharePublicRead('all', retry.signal, async () => { throw Error('offline'); }), /offline/);
  assert.equal(await sharePublicRead('all', retry.signal, async () => 'ready'), 'ready');
});

test('a store with only a telephone does not advertise WhatsApp', async () => {
  const { db } = reader();
  const { stores } = await readStore(db, 'shop-b');
  assert.equal(stores[0].phone, '+201000000001');
  assert.equal(stores[0].whatsapp, undefined);
});
