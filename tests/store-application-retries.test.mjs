import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server.js';
import { pendingFormIntent, storeApplicationIntent } from '../lib/store-application-intent.ts';

const server = 'data:text/javascript,export let db;export function set(value){db=value}export async function createSupabaseServerClient(){return db}';
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next(id + '.js', context);
    if (id === '@/lib/supabase-server') return next(server, context);
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    return next(id, context);
  },
});
const { set } = await import(server);
const { POST } = await import('../app/api/stores/route.ts');
hooks.deregister();

const form = {
  name_ar: 'متجر', name_en: 'Store', area_id: 'test-zone', phone: '01012345678', contact_name: 'Applicant',
  address_ar: 'القاهرة', address_en: 'Cairo', location_url: 'https://maps.google.com/?q=30,31', consent: true,
};
const origin = 'https://catalog.invalid';
function submit(fields) {
  return POST(new NextRequest(origin + '/api/stores', {
    method: 'POST', headers: { origin }, body: JSON.stringify({ ...form, ...fields }),
  }));
}

// Simulate PostgREST with the real query builder and a unique slug index.
function fixture() {
  const rows = new Map();
  const state = { rows, user: 'merchant', role: 'owner', writes: 0 };
  const db = createClient(origin, 'test', {
    accessToken: async () => null, db: { retry: false },
    global: {
      async fetch(input, init) {
        const { pathname, searchParams: q } = new URL(input);
        const table = pathname.split('/').at(-1);
        if (table === 'profiles') return Response.json([{ account_type: 'merchant' }]);
        if (table === 'areas') return Response.json([{ id: form.area_id }]);
        if (table === 'submit_store_application') {
          const p = JSON.parse(init.body);
          if (rows.has(p.p_slug)) return Response.json(state.cap ? { code: '23514', message: 'application_unavailable' }
            : { code: '23505' }, { status: 409 });
          const result = { id: crypto.randomUUID(), slug: p.p_slug, status: 'pending' };
          rows.set(p.p_slug, {
            ...result, owner: state.user, location_url: null, phone: p.p_phone, area_id: p.p_area_id,
            name_ar: p.p_name_ar, name_en: p.p_name_en, address_ar: p.p_address_ar, address_en: p.p_address_en,
            description_ar: p.p_description_ar || null, description_en: p.p_description_en || null,
          });
          return Response.json(result);
        }
        if (table !== 'stores') throw new Error('unexpected request');
        if (q.has('slug')) {
          const row = rows.get(q.get('slug').slice(3));
          const access = q.get('select').includes('store_members!inner') &&
            q.get('store_members.profile_id') === 'eq.' + row.owner &&
            q.get('store_members.member_role') === 'eq.' + state.role;
          return Response.json(access ? [row] : []);
        }
        const row = [...rows.values()].find(item => q.get('id') === 'eq.' + item.id);
        if (init.method === 'PATCH') {
          if (state.locationUnavailable) throw new Error('offline');
          if (q.get('status') !== 'eq.pending' || q.get('location_url') !== 'is.null') throw new Error('unguarded write');
          if (row.location_url || row.status !== 'pending') return Response.json([]);
          Object.assign(row, JSON.parse(init.body));
          state.writes++;
        }
        return Response.json([row]);
      },
    },
  });
  set({ auth: { getUser: async () => ({ data: { user: { id: state.user } } }) },
    from: db.from.bind(db), rpc: db.rpc.bind(db) });
  return state;
}

test('pending applications survive a tab reload without storing merchant details', async () => {
  const memory = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key),
  } });
  try {
    const first = await storeApplicationIntent('owner', form);
    const { storeApplicationIntent: resume } = await import('../lib/store-application-intent.ts?reload');
    const retry = await resume('owner', { ...form, name_en: ' Store ' });
    assert.equal(retry.id, first.id);
    assert.notEqual((await resume('other', form)).id, first.id);
    assert.notEqual((await resume('owner', { ...form, address_en: 'New' })).id, first.id);
    assert.doesNotMatch(JSON.stringify([...memory]), /Applicant|01012345678|owner|Cairo/);
    retry.complete();
    assert.notEqual((await resume('owner', form)).id, first.id);
  } finally { delete globalThis.sessionStorage; }
});

test('blocked storage keeps retries in memory and separates application and product intents', async () => {
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('blocked'); } });
  try {
    const get = scope => pendingFormIntent(scope, 'same-account', 'same-payload');
    const [first, retry] = await Promise.all([get('application'), get('application')]);
    assert.equal(first.id, retry.id);
    assert.notEqual(first.id, (await get('product')).id);
    first.complete();
    const next = await get('application');
    assert.notEqual(next.id, first.id);
    retry.complete();
    assert.equal((await get('application')).id, next.id);
  } finally { delete globalThis.sessionStorage; }
});

test('concurrent retries share a single application and location, even at the pending cap', async () => {
  const state = fixture();
  const intent = { request_id: crypto.randomUUID(), name_en: 'a'.repeat(46) + ' ' + 'b'.repeat(65) };
  const responses = await Promise.all([submit(intent), submit(intent)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
  const [first, retry] = await Promise.all(responses.map(r => r.json()));
  assert.equal(first.locationSaved, true);
  assert.equal(first.pinReady, true);
  assert.equal(state.rows.get(first.application.slug).latitude, 30);
  assert.equal(state.rows.get(first.application.slug).longitude, 31);
  assert.deepEqual(first, retry);
  assert.equal(state.rows.size, 1);
  assert.equal(state.writes, 1);
  assert.equal(first.application.slug.length <= 80, true);
  assert.match(first.application.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  state.cap = true;
  assert.deepEqual(await (await submit(intent)).json(), first);
  assert.equal((await submit({ ...intent, phone: '01012345670' })).status, 409);
  state.user = 'stranger';
  assert.equal((await submit(intent)).status, 409);
  state.user = 'merchant';
  state.role = 'manager';
  assert.equal((await submit(intent)).status, 409);
});

test('failed optional location save does not lose the application or overwrite a later edit', async () => {
  const state = fixture();
  const intent = { request_id: crypto.randomUUID() };
  state.locationUnavailable = true;
  const saved = await (await submit(intent)).json();
  assert.equal(saved.locationSaved, false);
  assert.equal(saved.pinReady, null);
  state.locationUnavailable = false;
  assert.equal((await (await submit(intent)).json()).locationSaved, true);
  const row = state.rows.get(saved.application.slug);
  row.location_url = 'https://maps.google.com/?q=31,32';
  assert.equal((await (await submit(intent)).json()).locationSaved, false);
  assert.equal(row.location_url, 'https://maps.google.com/?q=31,32');
  assert.equal(state.rows.size, 1);
  assert.equal((await submit({ request_id: crypto.randomUUID(), location_url: undefined })).status, 201);
  assert.equal(state.rows.size, 2);
});

test('invalid and missing request IDs fail before a write', async () => {
  const state = fixture();
  for (const request_id of [undefined, 'bad', '1234', 12]) {
    assert.equal((await submit({ request_id })).status, 400);
  }
  assert.equal(state.rows.size, 0);
});
