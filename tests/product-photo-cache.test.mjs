import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';

const site = 'https://shop.example';
const origin = 'https://catalog.supabase.co';
const id = '01000000-0000-4000-8000-000000000001';
const store = '01000000-0000-4000-8000-000000000002';
const image = origin + '/storage/v1/object/public/product-images/' + store + '/01000000-0000-4000-8000-000000000003.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const previous = process.env;
process.env = { ...previous, NEXT_PUBLIC_SITE_URL: site, NEXT_PUBLIC_SUPABASE_URL: origin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-publishable' };
after(() => { process.env = previous; });

// Route the real grid wrapper to the media handler without building the Worker.
const route = new URL('../app/media/products/[id]/route.ts', import.meta.url).href;
const wrapper = new URL('../ops/silk-19/cc-release.js', import.meta.url).href;
const local = code => ({ url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true });
const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === 'next/server') return local('export const after = job => globalThis.queuePhotoWrite(job)');
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, ctx);
    if (ctx.parentURL === wrapper && name === './silk-assets.js') return local('export default {}');
    if (ctx.parentURL === wrapper && name === './index.js') return local(`
      import { GET, HEAD } from '${route}';
      export default { fetch(req) {
        const id = new URL(req.url).pathname.split('/').pop();
        return (req.method === 'HEAD' ? HEAD : GET)(req, { params: Promise.resolve({ id }) });
      } };
    `);
    return next(name, ctx);
  },
});
const { default: worker } = await import(wrapper);
hooks.deregister();

function setup(t) {
  globalThis.queuePhotoWrite = job => job();
  t.after(() => { delete globalThis.queuePhotoWrite; });
  const original = globalThis.caches;
  t.after(() => {
    if (original === undefined) delete globalThis.caches;
    else globalThis.caches = original;
  });
  const state = {
    rows: [{ id, store_id: store, images: [image], updated_at: '2026-12-20T00:00:00Z' }],
    responses: new Map(), queries: [], storage: [], keys: [], cacheNames: [],
    stored: () => new Response(png, { headers: { 'content-type': 'image/png', 'set-cookie': 'upstream=1' } }),
  };
  globalThis.caches = {
    async open(name) {
      state.cacheNames.push(name);
      return {
        async match(key) { state.keys.push(key); return state.responses.get(key)?.clone(); },
        async put(key, response) { state.responses.set(key, response); },
      };
    },
  };
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init);
    if (req.url.startsWith(origin + '/rest/v1/products?')) {
      state.queries.push(new URL(req.url).searchParams);
      return state.rows ? Response.json(state.rows) : Response.json({}, { status: 403 });
    }
    state.storage.push(req);
    return state.stored(req);
  });
  return state;
}

function request(tag, method = 'GET', direct = false) {
  const path = direct ? '/media/products/' + id : '/images/cc-grid-' + id + '.png';
  const headers = tag ? { 'If-None-Match': tag } : {};
  return worker.fetch(new Request(site + path, { method, headers }), {}, {});
}

test('a slow or failed edge write is tracked separately from the validated image response', async t => {
  const s = setup(t);
  const blocked = Promise.withResolvers();
  let write;
  globalThis.queuePhotoWrite = job => { write = job(); };
  globalThis.caches.open = async () => ({
    async match() {},
    async put() { await blocked.promise; throw Error('cache unavailable'); },
  });
  const response = await request();
  assert.ok(write instanceof Promise);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  blocked.resolve();
  await write;
  s.rows = [];
  assert.equal((await request(response.headers.get('etag'))).status, 404);
  assert.equal(s.queries.length, 2);
  assert.equal(s.storage.length, 1);
});

test('grid hit and 304 require a fresh public lookup and a validated photo, even after unpublishing', async t => {
  const s = setup(t);
  const first = await request();
  assert.equal(first.status, 200);
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), png);
  const tag = first.headers.get('etag');
  assert.match(tag, /^W\/"cc-grid-[0-9a-f-]{36}"$/);
  assert.match(first.headers.get('server-timing'), /^image;desc="miss";dur=\d+$/);
  assert.equal(first.headers.get('cache-control'), 'private, max-age=60, must-revalidate');
  for (const name of ['set-cookie', 'x-cc-photo-key', 'x-cc-grid-tag']) assert.equal(first.headers.has(name), false);
  assert.deepEqual(s.cacheNames, ['cc-published-photos-v1']);
  assert.match(s.keys[0], /^https:\/\/shop\.example\/_edge\/photos\/[0-9a-f]{64}$/);
  assert.equal(s.responses.get(s.keys[0]).headers.get('cache-control'), 'public, max-age=3600');
  const hit = await request(tag, 'GET', true);
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get('cache-control'), 'private, no-store');
  assert.match(hit.headers.get('server-timing'), /desc="hit"/);
  assert.equal(hit.headers.get('etag'), tag);
  assert.deepEqual(Buffer.from(await hit.arrayBuffer()), png);
  const head = await request(tag, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal(head.headers.get('etag'), tag);
  const validated = await request(tag);
  assert.equal(validated.status, 304);
  assert.equal(validated.body, null);
  assert.equal(validated.headers.get('cache-control'), 'private, max-age=60, must-revalidate');
  assert.equal(validated.headers.get('etag'), tag);
  assert.match(validated.headers.get('server-timing'), /desc="hit"/);
  s.rows = [];
  assert.equal((await request(tag)).status, 404);
  s.rows = null;
  assert.equal((await request(tag)).status, 503);
  assert.equal(s.queries.length, 6);
  for (const query of s.queries) {
    assert.match(query.get('select'), /updated_at,stores!inner\(status\)/);
    assert.equal(query.get('id'), 'eq.' + id);
    assert.equal(query.get('active'), 'eq.true');
    assert.equal(query.get('stores.status'), 'eq.active');
  }
  assert.equal(s.keys.length, 4);
  assert.equal(s.storage.length, 1);
  assert.equal(s.storage[0].url, image);
});

test('a fresh revision, a changed image or an expired entry each need a new grid validator', async t => {
  const s = setup(t);
  let tag = (await request()).headers.get('etag');
  for (const change of [
    () => { s.rows[0].updated_at = '2026-12-21T00:00:00Z'; },
    () => { s.rows[0].images = [image.replace('003.png', '004.png')]; },
    () => s.responses.clear(),
  ]) {
    change();
    const res = await request(tag);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('server-timing'), /desc="miss"/);
    assert.notEqual(res.headers.get('etag'), tag);
    tag = res.headers.get('etag');
  }
  assert.equal(new Set(s.keys).size, 3);
  assert.equal(s.storage.length, 4);
});

test('malformed cache entries cannot produce 304 or bypass storage byte and header checks', async t => {
  const s = setup(t);
  const tag = (await request()).headers.get('etag');
  const key = s.keys[0];
  const saved = s.responses.get(key);
  s.stored = () => new Response('invalid', { headers: { 'content-type': 'image/png' } });
  for (const [body, header, value] of [
    [png, 'X-CC-Photo-Key', 'wrong'],
    [png, 'content-type', 'image/jpeg'],
    [png, 'content-type', 'text/html'],
    [png, 'content-length', '5242881'],
    [png, 'content-length', '55'],
    ['not a picture', 'content-type', 'image/png'],
  ]) {
    const headers = new Headers(saved.headers);
    headers.set(header, value);
    const invalid = new Response(body, { headers });
    s.responses.set(key, invalid);
    const result = await request(tag);
    assert.equal(result.status, 502);
    assert.equal(result.headers.get('cache-control'), 'private, no-store');
    assert.equal(result.body, null);
    assert.equal(result.headers.has('etag'), false);
    assert.equal(s.responses.get(key), invalid);
  }
  assert.equal(s.storage.length, 7);
});

test('missing revision or inaccessible Cache API bypasses caching without skipping publication', async t => {
  const s = setup(t);
  const revision = s.rows[0].updated_at;
  s.rows[0].updated_at = null;
  const missing = await request('*');
  s.rows[0].updated_at = revision;
  globalThis.caches.open = async () => { throw Error('cache unavailable'); };
  const offline = await request('*');
  for (const res of [missing, offline]) {
    assert.equal(res.status, 200);
    assert.match(res.headers.get('server-timing'), /desc="bypass"/);
    assert.equal(res.headers.has('etag'), false);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal(s.queries.length, 2);
  assert.equal(s.storage.length, 2);
  assert.equal(s.keys.length, 0);
});

// Deterministic simulated browser clock. Actual grid, media, SDK and cache
// handlers run on every network miss. Only Storage and REST are fixtures.
test('grid request budget for repeat views and revalidation after unpublishing', async t => {
  const s = setup(t);
  let freshUntil = 0;
  let tag;
  const visits = [];
  async function view(second) {
    if (second < freshUntil) return visits.push('local');
    const response = await request(tag);
    const policy = response.headers.get('cache-control');
    visits.push(response.status);
    if (response.ok || response.status === 304) {
      assert.match(policy, /\bprivate\b/);
      assert.match(policy, /\bmust-revalidate\b/);
      const lifetime = Number(policy.match(/max-age=(\d+)/)?.[1] ?? 0);
      freshUntil = second + lifetime;
      tag = response.headers.get('etag');
      if (response.status === 200) assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
    } else {
      freshUntil = 0;
      tag = null;
      assert.equal(policy,'private, no-store');
    }
  }
  for (const second of [0, 5, 30, 59, 60, 61, 119]) await view(second);
  s.rows = [];
  await view(120);
  await view(121);
  assert.deepEqual(visits, [200, 'local', 'local', 'local', 304, 'local', 'local', 404, 404]);
  assert.equal(s.queries.length, 4);
  assert.equal(s.storage.length, 1);
  t.diagnostic(JSON.stringify({visits, lookups:s.queries.length, storage:s.storage.length}));
});
