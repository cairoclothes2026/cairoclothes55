import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, mock, test } from 'node:test';

const root = new URL('../', import.meta.url);
const origin = 'https://fixture.supabase.co';
const store = '00000000-0000-4000-8000-000000000010';
const id = '00000000-0000-4000-8000-000000000020';
const key = '00000000-0000-4000-8000-000000000030';
const base = `${origin}/storage/v1/object/public/product-images/${store}/${key}`;
const photo = base + '.png';
const previous = process.env;
process.env = { ...previous, NEXT_PUBLIC_SUPABASE_URL: origin, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture' };
const network = mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected fetch'); });
after(() => {
  network.mock.restore();
  delete globalThis.mediaFixture;
  process.env = previous;
});
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === 'next/server') return next('next/server.js', context);
    if (name === '@supabase/supabase-js') {
      const stub = 'export const createClient = () => globalThis.mediaFixture';
      return { url: 'data:text/javascript,' + encodeURIComponent(stub), shortCircuit: true };
    }
    if (name.startsWith('@/lib/')) return next(new URL(name.slice(2) + '.ts', root).href, context);
    return next(name, context);
  },
});
const { GET, HEAD } = await import('../app/media/products/[id]/route.ts');
const { storageImageUrl, productImagePath } = await import('../lib/product-image-path.ts');
const { isOwnStoreImage } = await import('../lib/product-image-path.ts');
hooks.deregister();

function request(handler, image) {
  globalThis.mediaFixture = {
    from() { return this; }, select() { return this; }, eq() { return this; },
    maybeSingle() { return { data: { id, store_id: store, images: [image] } }; },
  };
  const req = new Request('https://shop.example/media/products/' + id, {
    method: handler === HEAD ? 'HEAD' : 'GET',
    headers: { Cookie: 'session=fixture', Authorization: 'Bearer fixture' },
  });
  return handler(req, { params: Promise.resolve({ id }) });
}

test('edits, catalog links and media reads agree on all supported image names', () => {
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const url = base + '.' + ext;
    assert.equal(storageImageUrl(url, store), url);
    assert.equal(isOwnStoreImage(url, store), true);
    assert.equal(productImagePath(id, url, store), '/media/products/' + id);
  }
});

test('foreign or noncanonical image references stop before any outbound request', async () => {
  network.mock.resetCalls();
  for (const url of [
    photo.replace(origin, 'https://other.supabase.co'), photo.replace(store, id),
    photo.replace('https:', 'http:'), photo.replace(key, 'name'), photo.replace(key, 'sub/' + key),
    photo + '?v=1', photo + '#fragment', photo + '/', photo + '.jpg', base + '.svg',
  ]) {
    assert.equal(storageImageUrl(url, store), undefined);
    assert.equal(isOwnStoreImage(url, store), false);
    assert.equal(productImagePath(id, url, store), undefined);
    assert.equal((await request(GET, url)).status, 404);
  }
  assert.equal(network.mock.callCount(), 0);
});

test('storage redirects stop after one anonymous request and never reach the client', async () => {
  network.mock.resetCalls();
  network.mock.mockImplementationOnce(async () => Response.redirect('https://other.example/photo.png', 302));
  const res = await request(GET, photo);
  assert.equal(res.status, 502);
  assert.equal(res.headers.has('Location'), false);
  assert.equal(network.mock.callCount(), 1);
  const outbound = new Request(...network.mock.calls[0].arguments);
  assert.equal(outbound.url, photo);
  assert.equal(outbound.redirect, 'manual');
  assert.equal(outbound.credentials, 'omit');
  assert.equal(outbound.headers.has('Cookie'), false);
  assert.equal(outbound.headers.has('Authorization'), false);
});

test('HEAD preserves a valid image type without forwarding storage cookies or downloading the body', async () => {
  network.mock.resetCalls();
  network.mock.mockImplementationOnce(async () => new Response(null, {
    headers: { 'Content-Type': 'image/png', 'Content-Length': '100', 'Set-Cookie': 'test=fixture' },
  }));
  const res = await request(HEAD, photo);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'image/png');
  assert.equal(res.headers.has('Set-Cookie'), false);
  assert.equal(res.body, null);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(new Request(...network.mock.calls[0].arguments).method, 'HEAD');
});
