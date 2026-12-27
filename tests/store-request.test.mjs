import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { NextRequest } from 'next/server.js';
import { storeFormIssue } from '../lib/form-submit.ts';
import { limitApplications, limitStoreEdits, readStoreForm, storeWriteBudget } from '../lib/store-request.ts';

const origin = 'https://catalog.invalid';
function request(body, headers = {}) {
  return new NextRequest(origin + '/api/stores', { method: 'POST', headers: { origin, ...headers }, body });
}

test('store forms count streamed bytes, even across a split UTF-8 character at the size limit', async () => {
  const name = 'م'.repeat(16383);
  const bytes = Buffer.from(JSON.stringify(name));
  assert.equal(bytes.length, 32768);
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(bytes.subarray(0, 2));
    controller.enqueue(bytes.subarray(2));
    controller.close();
  } });
  assert.equal(await readStoreForm(request(stream)), name);
  let cancelled = false;
  const excess = new ReadableStream({
    start(controller) { controller.enqueue(bytes); controller.enqueue(Buffer.from(' ')); },
    cancel() { cancelled = true; },
  });
  const result = await readStoreForm(request(excess, { 'content-length': '1' }));
  assert.equal(result.status, 413);
  assert.deepEqual(await result.json(), { error: 'form_too_large' });
  assert.equal(cancelled, true);
});

test('invalid body, broken JSON, bad UTF-8 and oversized declared lengths stop early', async () => {
  for (const body of [null, '{', Uint8Array.of(34, 255, 34)]) {
    const response = await readStoreForm(request(body));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_request' });
  }
  const declared = request('{}', { 'content-length': '32769' });
  assert.equal((await readStoreForm(declared)).status, 413);
  assert.equal(declared.bodyUsed, false);
});

test('store write budget rolls per user and denied requests do not extend the minute', async () => {
  const spend = storeWriteBudget(2);
  assert.equal(spend('first', 0), null);
  assert.equal(spend('first', 12000), null);
  assert.equal(spend('other', 12001), null);
  const denied = spend('first', 12001);
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get('retry-after'), '48');
  assert.match(denied.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await denied.json(), { error: 'retry_later', retry_after: 48 });
  assert.equal(spend('first', 59999).headers.get('retry-after'), '1');
  assert.equal(spend('first', 60000), null);
  assert.equal(spend('first', 60001).headers.get('retry-after'), '12');
  assert.equal(spend('first', 72000), null);
});

test('store edits and applications have independent per-account budgets', () => {
  for (let i = 0; i < 12; i++) assert.equal(limitApplications('sample', 0), null);
  assert.equal(limitApplications('sample', 0).status, 429);
  for (let i = 0; i < 30; i++) assert.equal(limitStoreEdits('sample', 0), null);
  assert.equal(limitStoreEdits('sample', 0).status, 429);
  assert.equal(limitStoreEdits('other', 0), null);
  assert.equal(limitApplications('other', 0), null);
});

test('form notices distinguish oversized requests and bounded retry delays in both languages', () => {
  const issue = (status, language, delay) => storeFormIssue(new Response(null, {
    status, headers: delay === undefined ? {} : { 'Retry-After': delay },
  }), language);
  assert.match(issue(413, 'ar'), /أكبر من المسموح/);
  assert.match(issue(413, 'en'), /too large/);
  assert.match(issue(429, 'ar', '60'), /60 ثانية/);
  assert.match(issue(429, 'en', '1'), /1 second\./);
  assert.match(issue(429, 'en', '2'), /2 seconds/);
  for (const delay of [undefined, '0', '-1', '1.1', '61', 'invalid']) {
    assert.match(issue(429, 'ar', delay), /انتظر/);
    assert.match(issue(429, 'en', delay), /shortly/);
  }
  assert.equal(issue(400, 'ar'), null);
  assert.equal(issue(503, 'en'), null);
});

test('POST /api/stores checks the authenticated user budget before profile, area or application access', async t => {
  const stub = 'data:text/javascript,export let db;export function set(v){db=v}export const createSupabaseServerClient=()=>db;export const notifyApplication=()=>db.notify()';
  const hooks = registerHooks({ resolve(name, context, next) {
    if (name === '@/lib/supabase-server' || name === '@/lib/store-notification') return next(stub, context);
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  } });
  const { POST } = await import('../app/api/stores/route.ts').finally(() => hooks.deregister());
  const { set } = await import(stub);
  const calls = [];
  let user = null;
  set({
    auth: { getUser() { calls.push('auth'); return { data: { user } }; } },
    from(table) {
      calls.push(table);
      return { select() { return this; }, eq() { return this; }, maybeSingle() {
        return { data: table === 'profiles' ? { account_type: 'merchant' } : { id: 'zone' } };
      } };
    },
    rpc(name, params) {
      calls.push(name);
      return { data: { id: 'new-store', slug: params.p_slug, status: 'pending' } };
    },
    notify() { calls.push('notify'); },
  });
  const submit = () => POST(request(JSON.stringify({
    request_id: crypto.randomUUID(), user_id: crypto.randomUUID(), name_ar: 'محل', name_en: 'Shop',
    area_id: 'zone', phone: '01012345678', contact_name: 'Test', address_ar: 'القاهرة', address_en: 'Cairo', consent: true,
  })));
  for (const raw of ['null', '[]', 'invalid', '{}']) assert.equal((await POST(request(raw))).status, 400);
  assert.equal((await POST(request(' '.repeat(32769)))).status, 413);
  assert.deepEqual(calls, []);
  assert.equal((await submit()).status, 401);
  assert.deepEqual(calls.splice(0), ['auth']);
  t.mock.method(Date, 'now', () => 100000);
  user = { id: 'applicant' };
  const expected = ['auth', 'profiles', 'areas', 'submit_store_application', 'notify'];
  for (let i = 0; i < 12; i++) {
    assert.equal((await submit()).status, 201);
    assert.deepEqual(calls.splice(0), expected);
  }
  const blocked = await submit();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '60');
  assert.deepEqual(calls.splice(0), ['auth']);
  user = { id: 'another-applicant' };
  assert.equal((await submit()).status, 201);
  assert.deepEqual(calls, expected);
});
