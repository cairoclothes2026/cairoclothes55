import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { productImagePath } from '../lib/product-image-path.ts';
import { productImageMaxBytes } from '../lib/product-image.ts';

const hooks = registerHooks({
  resolve(name, ctx, next) {
    if (name === 'next/server') return next('next/server.js', ctx);
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, ctx);
    return next(name, ctx);
  },
});
const { GET, HEAD } = await import('../app/media/products/[id]/route.ts');
hooks.deregister();

const origin = 'https://catalog.supabase.co';
const id = '00000000-0000-4000-8000-000000000001';
const store = '00000000-0000-4000-8000-000000000002';
const file = '00000000-0000-4000-8000-000000000003.png';
const image = origin + '/storage/v1/object/public/product-images/' + store + '/' + file;
const record = { id, store_id: store, images: [image] };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const opts = { headers: { 'content-type': 'image/png', 'x-robots-tag': 'none', 'set-cookie': 'upstream=1' } };

function setup(t, rows = [record], storage = () => new Response(png, opts)) {
  for (const [k, v] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: origin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-publishable' })) {
    const previous = process.env[k];
    process.env[k] = v;
    t.after(() => { if (previous === undefined) delete process.env[k]; else process.env[k] = previous; });
  }
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init);
    calls.push(req);
    return req.url.startsWith(origin + '/rest/v1/products?') ? Response.json(rows) : storage(req);
  });
  return calls;
}

function request(method = 'GET', product = id) {
  const req = new Request('https://site.example/media/products/' + product, {
    method, headers: { cookie: 'visitor=1', authorization: 'Bearer test-user' },
  });
  return (method === 'GET' ? GET : HEAD)(req, { params: Promise.resolve({ id: product }) });
}

test('the image address is a product ID and only accepts the configured upload layout', t => {
  setup(t);
  assert.equal(productImagePath(id, image), '/media/products/' + id);
  for (const input of [image + '?size=10', image + '#hash', image + '/extra', image.replace('https:', 'http:'),
    image.replace('catalog.', 'other.'), image.replace('catalog.', 'name@catalog.'),
    image.replace('product-images', 'private'), image.replace(file, '../' + file),
    image.replace(file, '%2e%2e%2f' + file), image.replace('.png', '.svg'), 'photo-1', undefined]) {
    assert.equal(productImagePath(id, input), undefined);
  }
  assert.equal(productImagePath('not-a-product', image), undefined);
  assert.equal(productImagePath(id, image, id), undefined);
});

test('anonymous public read serves identical bytes without forwarding credentials or storage directives', async t => {
  const calls = setup(t);
  const res = await request();
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-robots-tag'), null);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.equal(calls.length, 2);
  const [db, photo] = calls;
  const params = new URL(db.url).searchParams;
  assert.equal(params.get('id'), 'eq.' + id);
  assert.equal(params.get('active'), 'eq.true');
  assert.equal(params.get('stores.status'), 'eq.active');
  assert.match(params.get('select'), /stores!inner/);
  assert.equal(db.headers.get('apikey'), 'test-publishable');
  assert.equal(db.headers.get('cookie'), null);
  assert.equal(photo.url, image);
  assert.equal(db.redirect, 'manual');
  assert.equal(photo.redirect, 'manual');
  for (const name of ['authorization', 'cookie', 'apikey']) assert.equal(photo.headers.get(name), null);
});

test('HEAD reads storage headers only, with no response stream', async t => {
  const calls = setup(t, [record], () => new Response(null, opts));
  const res = await request('HEAD');
  assert.equal(res.status, 200);
  assert.equal(res.body, null);
  assert.equal(calls[1].method, 'HEAD');
});

test('invalid, unpublished or cross-store records never reach storage', async t => {
  const rows = [];
  const calls = setup(t, rows);
  assert.equal((await request('GET', 'invalid')).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await request()).status, 404);
  rows.push({ ...record, store_id: id });
  assert.equal((await request()).status, 404);
  rows[0] = { ...record, images: ['https://other.example/img.jpg'] };
  assert.equal((await request()).status, 404);
  assert.ok(calls.every(r => r.url.includes('/rest/v1/products?')));
});

test('reject redirects, invalid bytes, invalid image types, oversized headers and streams without a size', async t => {
  let canceled = false;
  const responses = [
    Response.redirect('https://other.example/'),
    new Response('invalid image', opts),
    new Response(png, { headers: { 'content-type': 'image/svg+xml' } }),
    new Response(png, { headers: { ...opts.headers, 'content-length': String(productImageMaxBytes + 1) } }),
    new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(512 * 1024)); },
      cancel() { canceled = true; },
    }), opts),
  ];
  setup(t, [record], () => responses.shift());
  for (let n = responses.length; n > 0; n--) {
    const res = await request();
    assert.equal(res.status, 502);
    assert.equal(res.body, null);
    assert.match(res.headers.get('cache-control'), /no-store/);
  }
  assert.equal(canceled, true);
});
