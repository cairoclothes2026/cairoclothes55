import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node's ESM resolver requires the extension that Next and Vinext supply.
const hooks = registerHooks({
  resolve(id, context, next) {
    return next(id === 'next/server' ? 'next/server.js' : id, context);
  },
});
const { proxy } = await import('../proxy.ts');
hooks.deregister();

const site = 'https://cairoclothes.com';
const visit = (path, headers = {}, method = 'GET') => proxy(new Request(site + path, { headers, method }));

test('shared, bookmarked and external English pages keep the explicit locale and query', () => {
  for (const source of ['none', 'cross-site', 'same-site']) {
    const response = visit('/en', { 'sec-fetch-site': source, 'accept-language': 'en', cookie: 'locale=en' });
    assert.equal(response.headers.get('x-middleware-next'), '1');
    assert.equal(response.headers.get('location'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.equal(visit('/en/?q=linen').headers.get('location'), null);
  const product = visit('/en/products/42?a=1&a=2', { referer: 'https://www.google.com/' }, 'HEAD');
  assert.equal(product.headers.get('location'), null);
  assert.equal(product.headers.get('x-middleware-next'), '1');
});

test('a local language switch and subsequent internal navigation stay in English', () => {
  assert.equal(visit('/en', { 'sec-fetch-site': 'same-origin' }).headers.get('x-middleware-next'), '1');
  assert.equal(visit('/en/stores', { referer: site + '/en' }).headers.get('x-middleware-next'), '1');
  assert.equal(visit('/en', { 'sec-fetch-site': 'none', referer: site + '/' }).status, 200);
});

test('Arabic, API, assets, POST and HTTPS upgrade behavior remain intact', () => {
  for (const path of ['/', '/ar/men', '/api/stores', '/enough', '/favicon.png']) {
    assert.equal(visit(path).headers.get('x-middleware-next'), '1');
  }
  assert.equal(visit('/en/account', {}, 'POST').headers.get('x-middleware-next'), '1');
  assert.equal(visit('/en', { 'x-forwarded-proto': 'http' }).status, 308);
});
