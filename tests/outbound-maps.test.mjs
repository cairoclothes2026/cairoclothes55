import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === '@/lib/map-location' ? new URL('../lib/map-location.ts', import.meta.url).href : name, context);
  },
});
const { resolvePin } = await import('../lib/map-pin.ts');
hooks.deregister();

function mockMap(t, targets = []) {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url: String(url), options });
    const location = targets[requests.length - 1];
    return location ? new Response(null, { status: 302, headers: { location } }) : new Response(null);
  });
  return requests;
}

const link = 'https://maps.app.goo.gl/Abc_45-67';
const pin = 'https://www.google.com/maps/@30.1,31.2,14z';
const coordinates = { latitude: 30.1, longitude: 31.2 };

test('direct pins, plain map pages and unapproved links never cause a server request', async t => {
  const requests = mockMap(t);
  assert.deepEqual(await resolvePin(pin), coordinates);
  for (const input of [null, '', 'https://www.google.com/maps/place/Cairo',
    'https://other.invalid/place', 'https://goo.gl/maps/a/b', 'http://maps.app.goo.gl/code']) {
    assert.equal(await resolvePin(input), null);
  }
  assert.equal(requests.length, 0);
});

test('only the short code is sent, each hop is checked and shares the same deadline', async t => {
  const legacy = 'https://goo.gl/maps/Cairo';
  const requests = mockMap(t, [legacy + '?tracking=other', pin]);
  assert.deepEqual(await resolvePin(link + '/?share=sample#pin'), coordinates);
  assert.deepEqual(requests.map(r => r.url), [link, legacy]);
  for (const { options } of requests) {
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.signal, requests[0].options.signal);
  }
});

test('a non-map redirect ends the lookup without a second request', async t => {
  const requests = mockMap(t, ['https://other.invalid/place']);
  assert.equal(await resolvePin(link), null);
  assert.deepEqual(requests.map(r => r.url), [link]);
});

test('repeated codes stop immediately even with different query strings', async t => {
  const requests = mockMap(t, [link + '?again=true']);
  assert.equal(await resolvePin(link), null);
  assert.equal(requests.length, 1);
});

test('a chain of new codes is bounded to four requests', async t => {
  const requests = mockMap(t, [link + 'b', link + 'c', link + 'd', link + 'e', pin]);
  assert.equal(await resolvePin(link), null);
  assert.equal(requests.length, 4);
});
