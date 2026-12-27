import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { gridCatalog } from '../ops/silk-19/grid-catalog.js';

// Exercise the actual reader against an in-memory PostgREST fixture.
// No environment credentials, network requests or real listings.
const fixture = 'data:text/javascript,' + encodeURIComponent(`
  export const calls = [];
  export let reply;
  export function respond(data) { reply = data }
  export async function publicRead(scope, read) {
    const rpc = async (name,args) => { calls.push({ scope,name,args }); return { data:reply,error:null } };
    return read({rpc});
  }
`);
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === './catalog-server') return next(fixture, context);
    if (/\/lib\/[^/]+\.ts$/.test(context.parentURL ?? '') && id.startsWith('./')) id += '.ts';
    return next(id, context);
  },
});
const { calls, respond } = await import(fixture);
const { categoryCatalogPage, pagedCatalog } = await import('../lib/paged-catalog.ts');
hooks.deregister();

const row = {
  source: 'database', areas: [{ id: 'nasr' }, { id: 'maadi' }],
  stores: [{ id: 'shop-a' }], products: [{ id: 'p25' }], sizes: ['S', '6XL', 'XXL', 'M'],
  totalProducts: 25, categoryTotal: 3000, totalStores: 1,
};

test('page two is already paged, with global facets, price and grouped Arabic size', async () => {
  respond(structuredClone(row));
  const { results } = await categoryCatalogPage('men', { page: '٢', area: 'nasr', size: '٦XL', max: '١٬٢٠٠', available: '1' });
  assert.equal(calls.at(-1).name,'catalog_page');
  assert.deepEqual(calls.at(-1).args, {
    p_kind: 'category', p_category: 'men', p_page: 2, p_store_page: 1, p_size: '5XL+',
    p_area: 'nasr', p_max: 1200, p_available: true,
  });
  assert.deepEqual(results.visible, row.products);
  assert.deepEqual(results.sizes, ['S','M','XXL','5XL+']);
  assert.deepEqual(results.districts,row.areas);
  assert.equal(results.total,25);
  assert.equal(results.pages,2);
});

test('directory filters and independent location page numbers partition the cache', async () => {
  respond({ ...row, products: [] });
  const offset = calls.length;
  for (const category of ['all','women']) await pagedCatalog({ kind: 'directory', category, storePage: 2 });
  for (const [page, storePage] of [[1,2],[2,1]]) await pagedCatalog({ kind: 'location', area: 'nasr', page, storePage });
  const reads = calls.slice(offset);
  assert.equal(reads.length,4);
  assert.equal(new Set(reads.map(call=>call.scope)).size,4);
  assert.equal(reads[0].args.p_category,null);
  assert.equal(reads[1].args.p_category,'women');
  assert.equal(reads[2].args.p_store_page,2);
  assert.equal(reads[3].args.p_page,2);
});

test('directory uses a dedicated cache key per area, category and store page', async () => {
  respond({ ...row, products: [] });
  const offset = calls.length;
  for (const area of [undefined, 'nasr', 'maadi']) {
    await pagedCatalog({ kind: 'directory', category: 'women', area, storePage: 2 });
  }
  const reads = calls.slice(offset);
  assert.deepEqual(reads.map(read => read.args.p_area), [null, 'nasr', 'maadi']);
  assert.equal(new Set(reads.map(read => read.scope)).size, 3);
  assert.ok(reads.every(({ args }) => args.p_kind === 'directory' && args.p_category === 'women' && args.p_store_page === 2));
});

test('stale filters do not display unfiltered results and oversized RPC responses fail closed', async () => {
  respond(structuredClone(row));
  const { results } = await categoryCatalogPage('kids', { size: 'missing' });
  assert.equal(results.error,'stale');
  assert.deepEqual(results.visible,[]);
  respond({ ...row, stores: Array(25).fill({}) });
  await assert.rejects(pagedCatalog({ kind: 'directory', category: 'men', storePage: 1 }), /catalog_page_unavailable/);
});

test('directory covers can use the grid cache without transferring any product rows', () => {
  const id = '41000000-0000-4000-8000-000000000001';
  const coverId = '42000000-0000-4000-8000-000000000002';
  const image = 'https://catalog.supabase.co/storage/v1/object/public/product-images/' + id + '/' + coverId + '.webp';
  const valid = { id, coverId, image };
  const catalog = gridCatalog({ source: 'database', products: [], stores: [valid,{...valid,id:coverId}] }, 'https://catalog.supabase.co');
  assert.equal(catalog.stores[0].image, '/images/cc-grid-' + coverId + '.webp');
  assert.equal(catalog.stores[1].image, image);
});
