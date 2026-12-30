import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { DEFAULT_CAMPAIGN } from '../lib/home-campaign.ts';
import { guardRequest, guardResponse } from '../ops/silk-19/guard.js';

const origin = 'https://local.invalid';
const endpoint = origin + '/api/admin/home-campaign';
const valid = { ...DEFAULT_CAMPAIGN, enabled: true, template: 'family' };
const fixture = code => ({ url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true });
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') return fixture('export const createSupabaseServerClient = () => globalThis.campaignDb');
    if (name === 'cloudflare:workers') return fixture('export const env = globalThis.campaignEnv');
    if (name === '@/lib/campaign-provider') return next(new URL('../ops/silk-19/campaign-provider.js', import.meta.url).href, context);
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  },
});
globalThis.campaignEnv = {};
const { createCampaignStore } = await import('../lib/campaign-store.ts');
const { campaignStore: fallback } = await import('../lib/campaign-provider.ts');
const { campaignStore: edge } = await import('../ops/silk-19/campaign-provider.js');
const { GET, POST } = await import('../app/api/admin/home-campaign/route.ts');
hooks.deregister();

test('no local storage or invalid document never invents an active campaign or successful save', async () => {
  assert.equal(await fallback.visible(), null);
  await assert.rejects(fallback.read());
  await assert.rejects(fallback.save(valid));
  for (const raw of ['{', 'x'.repeat(1025), JSON.stringify({ ...valid, version: 2 })]) {
    const invalid = createCampaignStore({ read: async () => raw });
    assert.equal(await invalid.visible(), null);
    await assert.rejects(invalid.read());
  }
});

test('one read per burst, time window checked on every hit and stale copy is bounded', async () => {
  let time = 1, reads = 0;
  const config = { ...valid, startsAt: new Date(100).toISOString(), endsAt: new Date(600_000).toISOString() };
  const storage = createCampaignStore({ read: async () => {
    if (++reads > 1) throw new Error('offline');
    return JSON.stringify(config);
  } }, () => time);
  assert.equal((await Promise.all(Array.from({ length: 50 }, () => storage.visible()))).filter(Boolean).length, 0);
  assert.equal(reads, 1);
  time = 100;
  assert.deepEqual(await storage.visible(), config);
  time = 65_000;
  assert.deepEqual(await storage.visible(), config);
  time = 300_001;
  assert.equal(await storage.visible(), null);
  assert.equal(reads, 3);
  const nearEnd = createCampaignStore({ read: async () => JSON.stringify(config) }, () => time);
  time = 599_999;
  assert.deepEqual(await nearEnd.visible(), config);
  time++;
  assert.equal(await nearEnd.visible(), null);
});

test('deadline and overlapping reads never revive a disabled campaign', async () => {
  const blocked = createCampaignStore({ read: () => new Promise(() => {}) }, Date.now, 5);
  assert.equal(await blocked.visible(), null);
  let release;
  const store = createCampaignStore({ read: () => new Promise(done => { release = done; }), replace: async () => {} });
  const loading = store.visible();
  await store.save(DEFAULT_CAMPAIGN);
  release(JSON.stringify(valid));
  assert.equal(await loading, null);
  assert.equal(await store.visible(), null);
});

test('real route and Worker adapter restrict operations to an authenticated administrator and one reserved key', async () => {
  let role = 'guest', reads = 0, writes = 0, value = null;
  globalThis.campaignDb = {
    auth: { getUser: async () => ({ data: { user: role === 'guest' ? null : { id: role } } }) },
    rpc: async name => ({ data: name === 'is_platform_admin' && role.startsWith('admin') }),
  };
  globalThis.campaignEnv.PHOTO_ALERTS = {
    async get(key) { reads++; assert.equal(key, 'z:ui:home:v1'); return value; },
    async put(key, body) { writes++; assert.equal(key, 'z:ui:home:v1'); value = body; },
  };
  const get = () => GET(new Request(endpoint));
  const post = (body = valid, headers = {}) => POST(new Request(endpoint, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  }));
  for (const [identity, status] of [['guest', 401], ['shopper', 403], ['merchant', 403]]) {
    role = identity;
    assert.equal((await get()).status, status);
    assert.equal((await post()).status, status);
  }
  role = 'admin';
  assert.equal((await post(valid, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await post(valid, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post(valid, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post({ ...valid, html: 'text' })).status, 400);
  assert.equal((await post('x'.repeat(2000))).status, 413);
  assert.equal(reads + writes, 0);
  assert.deepEqual(await (await get()).json(), { campaign: DEFAULT_CAMPAIGN });
  const saved = await post();
  assert.equal(saved.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await saved.json(), { campaign: valid });
  assert.deepEqual(await edge.visible(), valid);
  assert.deepEqual(await (await get()).json(), { campaign: valid });
  assert.equal((await post(DEFAULT_CAMPAIGN)).status, 200);
  assert.equal(await edge.visible(), null);
  globalThis.campaignEnv.PHOTO_ALERTS.put = async () => { throw new Error('offline'); };
  assert.equal((await post()).status, 503);
  assert.equal(await edge.visible(), null);
  assert.equal((await post()).status, 429);
  assert.equal(writes, 2);
});

test('guard excludes private build files and suppresses referrers from private screens', async () => {
  for (const path of ['/.env.local', '/folder/.git/config', '/.npmrc', '/main.js.map', '/x.css.map']) {
    const response = guardRequest(new Request(origin + path));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal(guardRequest(new Request(origin + '/.well-known/security.txt')), null);
  for (const path of ['/ar/login', '/en/account', '/api/admin/home-campaign']) {
    const response = await guardResponse(new Request(origin + path), new Response(''));
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
});
