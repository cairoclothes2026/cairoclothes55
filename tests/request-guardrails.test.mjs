import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Supply the framework runtime and resolve its extensionless imports in plain Node.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const { NextRequest } = await import('next/server.js');
const { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } =
  await import('next/experimental/testing/server.js');
const hooks = registerHooks({
  resolve(name, context, resolve) {
    if (name === 'next/server' || name === 'next/headers') return resolve(name + '.js', context);
    if (name.startsWith('@/lib/')) return resolve(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return resolve(name, context);
  },
});
const { proxy, config } = await import('../proxy.ts');
const { default: nextConfig } = await import('../next.config.ts');
const { POST: submitStore } = await import('../app/api/stores/route.ts');
hooks.deregister();

const origin = 'https://catalog.example';
const json = { origin, 'content-type': 'application/json; charset=utf-8' };

function run(path, method = 'GET', headers = {}, base = origin) {
  const url = base + path;
  assert.ok(unstable_doesMiddlewareMatch({ config, url, headers }), path);
  const response = proxy(new NextRequest(url, { method, headers }));
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return response;
}

test('reject untrusted state changes before consuming form data', async () => {
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    for (const headers of [{}, { ...json, origin: 'null' }, { ...json, origin: 'https://elsewhere.example' },
      { ...json, 'sec-fetch-site': 'cross-site' }]) {
      assert.equal(run('/api/merchant/products', method, headers).status, 403);
    }
  }
  const request = new NextRequest(origin + '/api/stores', { method: 'POST', body: '{}' });
  assert.equal((await submitStore(request)).status, 403);
  assert.equal(request.bodyUsed, false);
});

test('pass local preview and browser JSON writes, allow product image forms only', () => {
  const local = 'http://localhost:3002';
  assert.equal(run('/api/stores', 'POST', { ...json, origin: local }, local).status, 200);
  assert.equal(run('/api/product-click', 'POST', json).status, 200);
  assert.equal(run('/api/merchant/products', 'DELETE', json).status, 200);
  const form = { origin, 'content-type': 'multipart/form-data; boundary=sample' };
  for (const method of ['POST', 'PATCH']) assert.equal(run('/api/merchant/products', method, form).status, 200);
  assert.equal(run('/api/stores', 'POST', form).status, 415);
  assert.equal(run('/api/stores', 'POST', { origin, 'content-type': 'text/plain' }).status, 415);
});

test('private API reads and external OAuth returns pass without being shared', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    assert.equal(run('/api/admin/store-applications', method).headers.get('x-middleware-next'), '1');
  }
  const callback = run('/auth/callback?code=test', 'GET', { 'sec-fetch-site': 'cross-site' });
  assert.equal(callback.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(callback.headers.get('x-middleware-next'), '1');
  assert.equal(run('/en/admin', 'GET', { 'sec-fetch-site': 'same-origin' }).status, 200);
});

test('localized account pages have private cache policy while public routes keep their own policy', async () => {
  for (const path of ['/ar/admin', '/en/store-dashboard', '/ar/auth/continue', '/en/reset-password', '/ar/account']) {
    const response = await unstable_getResponseFromNextConfig({ url: origin + path, nextConfig });
    assert.equal(response.headers.get('cache-control'), 'private, no-store', path);
  }
  for (const path of ['/ar/stores/one', '/ar/products/one', '/_next/static/example.js']) {
    const { headers } = await unstable_getResponseFromNextConfig({ url: origin + path, nextConfig });
    assert.equal(headers.get('cache-control'), null);
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.match(headers.get('content-security-policy'), /form-action 'self'/);
  }
});
