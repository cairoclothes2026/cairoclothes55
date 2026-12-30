import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

// Keep the actual handler, anonymous client, catalog projection and revision cache.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next('next/server.js', context);
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    if (context.parentURL?.startsWith(new URL('../lib/', import.meta.url).href) && id.startsWith('./')) return next(id + '.ts', context);
    return next(id, context);
  },
});
const { POST } = await import('../app/api/catalog/page/route.ts');
const { requestDiscoveryPage } = await import('../lib/discovery-request.ts');
hooks.deregister();

const origin = 'https://shop.example';
const env = process.env;
process.env = { ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://catalog.invalid',
  NEXT_PUBLIC_SITE_URL: origin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'anonymous' };
after(() => { process.env = env; });
const ids = [1, 2, 3].map(n => '01000000-0000-4000-8000-00000000000' + n);
const cursor = [2, 0, 2, '-399.90', '-1798366800.123456', ids[1]];
const headers = { origin, 'content-type': 'application/json; charset=utf-8' };
const request = (body, extra = {}, search = '') => POST(new Request(origin + '/api/catalog/page' + search, {
  method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body),
}));

function fixture(t) {
  const state = { stamp: 'a'.repeat(32), pages: [], cache: new Map(), requests: [], failure: false };
  const old = globalThis.caches;
  t.after(() => { if (old === undefined) delete globalThis.caches; else globalThis.caches = old; });
  globalThis.caches = { async open() {
    return {
      async match(key) { return state.cache.get(key)?.clone(); },
      async put(key, response) { state.cache.set(key, response); },
    };
  } };
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init);
    state.requests.push(req);
    if (req.url.endsWith('/rpc/catalog_cache_revision')) return Response.json(state.stamp);
    const { p_filters, p_after } = await req.json();
    state.pages.push({ p_filters, p_after });
    if (state.failure) return Response.json({ message: 'internal error' }, { status: 503 });
    if (p_filters.nearby?.length === 0) return Response.json({ rows: [], stores: [], badges: [], cursor: null, total: 0 });
    const rows = (p_filters.ids ?? [ids[0]]).map(id => ({ id, store_id: 'shop', category: 'men', price_egp: 400, images: [] }));
    return Response.json({ rows, stores: [{ id: 'shop', area_id: 'nasr' }], badges: [],
      cursor: p_after || p_filters.ids ? null : cursor, total: p_filters.skipTotal ? null : p_filters.ids?.length ?? 21 });
  });
  return state;
}

test('the browser sends no session, checks the first page before charging and forwards an abort', async t => {
  const controller = new AbortController();
  const input = { query: 'قميص', order: 'ascending' };
  const calls = [];
  const data = { source: 'database', products: [], areas: [], stores: [], discovery: { total: 0 } };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init });
    return Response.json(data);
  });
  assert.deepEqual(await requestDiscoveryPage(input, undefined, controller.signal), data);
  const { url, init } = calls[0];
  assert.equal(url, '/api/catalog/page');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.mode, 'same-origin');
  assert.deepEqual(JSON.parse(init.body), { filters: input });
  controller.abort();
  assert.equal(init.signal.aborted, true);
  data.discovery.total = null;
  await assert.rejects(requestDiscoveryPage(input), /invalid_discovery_page/);
  assert.deepEqual(await requestDiscoveryPage({ ...input, skipTotal: true }, cursor), data);
});

test('Arabic filters and signed cursor keep separate revision-checked keys without credentials or raw terms', async t => {
  const state = fixture(t);
  const filters = { category: 'men', query: 'ق'.repeat(500), order: 'descending', columns: 2, area: 'مدينة نصر',
    size: '٦XL', attributes: { color: 'Olive', fabric: 'Cotton', pattern: '', piece_type: '' },
    maxPrice: 9999, onlyAvailable: true, metadata: false };
  const page = await request({ filters }, { cookie: 'private=1', authorization: 'Bearer private' });
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'private, no-store');
  const data = await page.json();
  assert.equal(data.products[0].price, 400);
  assert.deepEqual(data.discovery.after, cursor);
  assert.deepEqual(state.pages, [{ p_filters: filters, p_after: null }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.cache.size, 1);
  assert.match([...state.cache.keys()][0], /^https:\/\/shop\.example\/_edge\/catalog\/a{32}\/paged%3Adiscovery-v1%3A[a-f0-9]{64}$/);
  const reordered = Object.fromEntries(Object.entries(filters).reverse());
  assert.deepEqual(await (await request({ filters: reordered })).json(), data);
  assert.equal(state.pages.length, 1);
  await request({ filters, after: cursor });
  assert.deepEqual(state.pages[1], { p_filters: filters, p_after: cursor });
  await request({ filters: { ...filters, attributes: { ...filters.attributes, color: 'Blue' } } });
  assert.equal(state.pages.length, 3);
  state.stamp = 'b'.repeat(32);
  await request({ filters });
  assert.equal(state.pages.length, 4);
  const next = await request({ filters: { ...filters, skipTotal: true }, after: cursor });
  assert.equal((await next.json()).discovery.total, null);
  assert.equal(state.pages.length, 5);
  for (const req of state.requests) {
    assert.equal(req.headers.get('cookie'), null);
    assert.equal(req.headers.get('authorization'), 'Bearer anonymous');
    assert.equal(req.credentials, 'omit');
    assert.equal(req.redirect, 'manual');
    assert.match(req.url, /^https:\/\/catalog\.invalid\/rest\/v1\/rpc\/(catalog_cache_revision|cc_discovery_page)$/);
  }
});

test('one RPC batch for comparisons and distinct empty or populated nearby filters', async t => {
  const state = fixture(t);
  const page = await request({ filters: { ids } });
  assert.deepEqual((await page.json()).products.map(product => product.id), ids);
  assert.equal(state.pages.length, 1);
  const base = { category: null, area: 'all', columns: 5, size: '', query: '', onlyAvailable: false, order: 'featured' };
  for (const filters of [{ ...base, maxPrice: 0, nearby: [] }, { ...base, maxPrice: 10000, nearby: ids },
    { ...base, maxPrice: 0 }, { ...base, maxPrice: 0, nearby: [ids[0]] }]) {
    assert.equal((await request({ filters })).status, 200);
    assert.deepEqual(state.pages.at(-1).p_filters, filters);
  }
  assert.equal(state.pages.length, 5);
  await new Promise(resolve => setImmediate(resolve));
  const empty = await request({ filters: { ...base, maxPrice: 0, nearby: [] } });
  assert.equal((await empty.json()).discovery.total, 0);
  assert.equal(state.pages.length, 5);
});

test('reject unsupported filters, unknown input, invalid cursors and excess comparison IDs before reads', async t => {
  const state = fixture(t);
  const invalid = [{ columns: 6 }, { maxPrice: -1 }, { size: 'S'.repeat(65) }, { query: 'م'.repeat(501) },
    { category: 'all' }, { nearby: [null] }, { attributes: { unknown: '' } }, { attributes: { color: [] } },
    { ids: [...ids, ids[0]] }, { ids: [] }, { ids, order: 'featured' }, { metadata: 1 }, { skipTotal: true }, { skipTotal: 'no' }, { query: 'bad\0' },
    { onlyAvailable: 0 }, { order: 'unknown' }, { latitude: 1 }, { refresh: 2 }, { user: 'private' }, [], null];
  for (const body of [null, {}, { filters: {}, scope: 'other' }, ...invalid.map(filters => ({ filters })),
    { filters: { ids }, after: cursor }, { filters: {}, after: [] }, { filters: {}, after: [2, 0, 2, 0, 'NaN', ids[0]] },
    { filters: {}, after: [2, 0, 2, 0, '0', 'bad'] }]) {
    assert.equal((await request(body)).status, 400);
  }
  assert.equal((await request({ filters: {} }, {}, '?q=raw')).status, 400);
  assert.equal((await request({}, { origin: 'https://elsewhere.invalid' })).status, 403);
  assert.equal((await request({}, { 'content-type': 'text/plain' })).status, 415);
  assert.equal(state.requests.length, 0);
});

test('enforce the byte cap on both declared lengths and streamed bodies', async t => {
  const state = fixture(t);
  assert.equal((await request({}, { 'content-length': '65537' })).status, 413);
  const body = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(65536));
    controller.enqueue(new Uint8Array(1));
    controller.close();
  } });
  const result = await POST(new Request(origin + '/api/catalog/page', { method: 'POST', headers, body, duplex: 'half' }));
  assert.equal(result.status, 413);
  assert.equal(state.requests.length, 0);
});

test('failed discoveries return a retryable private error without caching or leaking the database reply', async t => {
  const state = fixture(t);
  state.failure = true;
  t.mock.method(console, 'warn', () => {});
  const result = await request({ filters: {} });
  assert.equal(result.status, 503);
  assert.equal(result.headers.get('retry-after'), '2');
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await result.json(), { error: 'service_unavailable' });
  assert.equal(state.cache.size, 0);
});
