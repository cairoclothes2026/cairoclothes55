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

test('price edits preserve the validator, replacement and expiry change it', async t => {
  const s = setup(t);
  let tag = (await request()).headers.get('etag');
  s.rows[0].updated_at = '2026-12-21T00:00:00Z';
  assert.equal((await request(tag)).status, 304);
  for (const change of [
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
  assert.equal(new Set(s.keys).size, 2);
  assert.equal(s.storage.length, 3);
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

test('missing storage and unpublished products are distinct, gallery checks accept bounded positions only',async t=>{
  const s=setup(t);
  const gallery=image.replace('003.png','004.png');
  s.rows[0].images.push(gallery);
  const primary=await request(null,'GET',true);
  assert.equal(primary.headers.get('X-CC-Photo-Count'),'2');
  const head=slot=>worker.fetch(new Request(site+'/media/products/'+id+'?slot='+slot,{method:'HEAD'}),{},{});
  assert.equal((await head(1)).status,200);
  assert.equal(s.storage.at(-1).url,gallery);
  for(const slot of ['-1','20','1e1','https://site.invalid','2']){
    assert.equal((await head(slot)).status,404);
  }
  assert.equal(s.storage.length,2);
  s.stored=()=>new Response(null,{status:404});
  const missing=await head(1);
  assert.equal(missing.status,404);
  assert.equal(missing.headers.get('X-CC-Photo-State'),'missing');
  s.rows=[];
  const hidden=await head(1);
  assert.equal(hidden.status,404);
  assert.equal(hidden.headers.has('X-CC-Photo-State'),false);
  assert.equal(s.storage.length,3);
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

test('100 cold requests perform 100 publication checks but share one storage read', async t => {
  const s = setup(t);
  const stored = s.stored;
  s.stored = async () => { await new Promise(done => setTimeout(done, 210)); return stored(); };
  const replies = await Promise.all(Array.from({ length: 100 }, () => request()));
  assert.equal(s.queries.length, 100);
  assert.equal(s.storage.length, 1);
  for (const response of replies) assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  s.rows = [];
  assert.equal((await request()).status, 404);
});
