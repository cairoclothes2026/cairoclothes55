import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server.js';
import { locationAttempt } from '../lib/location-attempt.ts';
import { parsePhotoSummary, uploadAdmission } from '../lib/store-image-quota.ts';
import { compressProductImage } from '../lib/product-image.ts';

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
const { PATCH } = await import('../app/api/merchant/store-location/route.ts');
hooks.deregister();

test('switching A to B to A invalidates both outstanding geolocation callbacks', () => {
  const attempts = locationAttempt();
  const a = attempts.begin('A'), b = attempts.begin('B');
  assert.equal(a.signal.aborted, true);
  assert.equal(a.current('A'), false);
  const latest = attempts.begin('A');
  assert.equal(b.current(), false);
  assert.equal(latest.current('B'), false);
  assert.equal(latest.current('A'), true);
  attempts.cancel();
  assert.equal(latest.current(), false);
});

test('location PATCH checks old URL and row revision, including zero updated rows', async () => {
  const origin = 'https://catalog.invalid', id = crypto.randomUUID();
  const old = 'https://maps.google.com/?q=30,31', next = 'https://maps.google.com/?q=30.2,31.2';
  const revision = '2026-01-02T12:00:00Z';
  let current = old, conflict = true;
  const writes = [];
  const db = createClient(origin, 'test', { accessToken: async () => null, db: {retry:false}, global: {
    async fetch(input, init) {
      const { pathname, searchParams } = new URL(input);
      if (pathname.endsWith('/store_members')) return Response.json([{ member_role:'owner' }]);
      if (init.method === 'GET') return Response.json([{location_url: current,updated_at: revision}]);
      const payload = JSON.parse(init.body);
      writes.push({ payload, searchParams });
      return Response.json(conflict ? [] : [{id, ...payload}]);
    },
  } });
  set({ auth: {getUser: async () => ({data:{user:{id}}})}, from: db.from.bind(db) });
  const submit = previous => PATCH(new NextRequest(origin + '/api/merchant/store-location', {
    method:'PATCH', headers:{origin}, body:JSON.stringify({store_id:id, location_url:next, previous_location_url:previous}),
  }));
  assert.equal((await submit(undefined)).status,400);
  assert.equal((await submit(null)).status,409);
  assert.equal(writes.length,0);
  assert.equal((await submit(old)).status,409);
  assert.equal(writes[0].searchParams.get('location_url'),'eq.'+old);
  assert.equal(writes[0].searchParams.get('updated_at'),'eq.'+revision);
  assert.equal(writes[0].searchParams.get('id'),'eq.'+id);
  conflict = false;
  current = null;
  const ok = await submit(null);
  assert.equal(ok.status,200);
  assert.equal(writes[1].searchParams.get('location_url'),'is.null');
  assert.equal((await ok.json()).latitude,30.2);
});

test('in-flight uploads are capped and releasing twice cannot consume a different slot', () => {
  const reserve = uploadAdmission();
  const first = reserve(), second = reserve();
  assert.equal(reserve(),null);
  first();
  first();
  const third = reserve();
  assert.equal(reserve(),null);
  second();
  third();
});

test('photo summary only exposes consistent counts', () => {
  const stats = { stored:22, unlinked:2, review:1 };
  assert.deepEqual(parsePhotoSummary({...stats, paths:['private']}),stats);
  for (const bad of [null, {}, {...stats, review:3}, {...stats,stored:1}, {...stats,unlinked:1.5}]) {
    assert.equal(parsePhotoSummary(bad),null);
  }
});

test('reject oversized phone canvas before spending memory on a decode', async t => {
  const bytes = new Uint8Array(32), view = new DataView(bytes.buffer);
  view.setUint32(0,0x89504e47);
  view.setUint32(16,12000);
  view.setUint32(20,8000);
  const previous = globalThis.createImageBitmap;
  const decode = t.mock.fn();
  globalThis.createImageBitmap = decode;
  t.after(() => {
    if (previous) globalThis.createImageBitmap = previous;
    else delete globalThis.createImageBitmap;
  });
  await assert.rejects(compressProductImage(new File([bytes], 'camera.png', {type:'image/png'})), /invalid_image/);
  assert.equal(decode.mock.callCount(),0);
});
