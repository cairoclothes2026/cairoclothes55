import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {confirmRelease, documentMatches, verifyRelease} from '../ops/silk-19/verify-release.mjs';

const html = '<html lang="ar"><script src="/cc19/static/chunk.js"></script>' +
  '<div id="discover"></div>/cc-hero-25.mjs /images/cc-walk-frame-25.webp</html>';

test('HTTP 200 alone cannot pass a bilingual release', () => {
  assert(documentMatches('/', html));
  assert(documentMatches('/en', html.replace('lang="ar"', 'lang="en"')));
  assert(!documentMatches('/en', html));
  assert(!documentMatches('/', html + '/cc-hero-23.mjs'));
  assert(!documentMatches('/', html.replace('discover', 'none')));
  assert(!documentMatches('/', html + 'Internal Server Error'));
  assert(!documentMatches('/sitemap.xml', html));
});

test('release probe denies off-site fetches, detects missing metrics and checks legacy still bytes', async () => {
  const checks = await verifyRelease(async request => {
    const path = new URL(request.url).pathname;
    assert.equal(new URL(request.url).origin,'https://cairoclothes.com');
    if (path.endsWith('.webp')) return new Response(path.includes('23.webp')
      ? 'mismatch' : readFileSync('public/images/cc-walk-frame-25.webp'), {headers:{'Content-Type':'image/webp'}});
    return new Response(html);
  },async (batch,env) => {
    await assert.rejects(env.STOREFRONT.fetch(new Request('https://example.org/',{redirect:'manual'})));
    batch.messages[0].ack();
  });
  assert.equal(checks.get('probe-film'),false);
  assert.equal(checks.get('/images/cc-walk-frame-23.webp'),false);
  assert.equal(checks.get('/images/cc-walk-frame-24.webp'),true);
  assert.equal(checks.get('/cc-walk-25.webm'),false);
});

test('allow propagation, then fail without redeploying or rolling back', async () => {
  let tries = 0;
  const delays = [];
  const run = () => confirmRelease(() => new Map([['film',++tries === 2]]),ms => delays.push(ms));
  await run();
  assert.deepEqual(delays,[10000]);
  await assert.rejects(run(),/active version/);
  assert.equal(tries,5);
});
