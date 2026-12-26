import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') {
      const client = 'export const createSupabaseServerClient = () => globalThis.photoTestDb';
      return { url: 'data:text/javascript,' + encodeURIComponent(client), shortCircuit: true };
    }
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const { PATCH, DELETE } = await import('../app/api/merchant/products/route.ts');
hooks.deregister();

const shop = '10000000-0000-4000-8000-000000000001';
const id = '20000000-0000-4000-8000-000000000002';
const origin = 'https://photofixture.supabase.co';
const prefix = origin + '/storage/v1/object/public/product-images/';
const old = shop + '/30000000-0000-4000-8000-000000000003.jpg';
const replacement = shop + '/40000000-0000-4000-8000-000000000004.webp';
const revision = '2026-12-21T14:00:00.123456+00:00';
const claim = ['list_detached_product_images', {p_store_id: shop, p_product_id: id}];

const before = process.env.NEXT_PUBLIC_SUPABASE_URL;
test.beforeEach(() => { process.env.NEXT_PUBLIC_SUPABASE_URL = origin; });
test.afterEach(() => {
  delete globalThis.photoTestDb;
  if (before === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = before;
});

async function run(method, { write, lookup = {data: [old]}, outage = false, concurrent = false, version = revision } = {}) {
  const calls = [];
  const store = {
    getPublicUrl(path) { return { data: { publicUrl: prefix + path } }; },
    async remove(paths) {
      calls.push(['remove', paths]);
      if (outage) throw new Error('offline');
      return { data: paths.map(name => ({name})) };
    },
  };
  globalThis.photoTestDb = {
    auth: { getUser: async () => ({ data: { user: { id: 'merchant' } } }) },
    from(table) {
      let mutation;
      const filters = {};
      return {
        select() { return this; }, eq(k, v) { filters[k] = v; return this; },
        update(values) { mutation = { id, ...values }; return this; },
        delete() { mutation = { id }; return this; },
        async maybeSingle() {
          if (table === 'store_members') return { data: { member_role: 'manager' } };
          if (table === 'stores') return { data: { id: shop, status: 'active' } };
          if (!mutation && method === 'DELETE') {
            assert.deepEqual(filters, {id, store_id:shop});
            return { data: concurrent ? {id} : null };
          }
          if (!mutation) return { data: {id, images: [prefix + old], updated_at: revision, price_egp: 150, discount_percent: 0} };
          calls.push('write');
          if (concurrent && filters.updated_at === revision) return {data: null, status: 200};
          return write ?? { data: mutation, status: 200 };
        },
      };
    },
    async rpc(name, args) {
      if (name === 'reserve_merchant_product_write') return { data: 0 };
      calls.push([name, args]);
      return lookup;
    },
    storage: { from() { return store; } },
  };
  const nextUrl = new URL('https://shop.invalid/api/merchant/products');
  const request = new Request(nextUrl, {
    method, headers: { origin: nextUrl.origin },
    body: JSON.stringify({store_id: shop, product_id: id, name_ar: 'قميص', name_en: 'Shirt',
      category: 'men', price_egp: 150, previous_updated_at: version, image_url: prefix + replacement}),
  });
  const result = await (method === 'DELETE' ? DELETE : PATCH)(Object.assign(request, {nextUrl}));
  return { status: result.status, calls };
}

for (const method of ['PATCH', 'DELETE']) {
  test(method + ' removes only a detached image after a confirmed write', async () => {
    assert.deepEqual(await run(method), { status: 200, calls: ['write', claim, ['remove', [old]]] });
  });

  test(method + ' never requests deletion of a shared image or after a failed mutation', async () => {
    assert.deepEqual(await run(method, {lookup: {data: []}}), {status: 200, calls: ['write', claim]});
    assert.deepEqual(await run(method, {write: {data: null, status: 200}}), {status: method === 'PATCH' ? 409 : 404, calls: ['write']});
    assert.deepEqual(await run(method, {write: {error: {code:'42501'}, status: 403}}), {status: 400, calls: ['write']});
  });
}

test('PATCH matches the gallery revision and never cleans up after a concurrent replacement', async () => {
  assert.deepEqual(await run('PATCH', { concurrent: true }), {status: 409, calls: ['write']});
});

test('DELETE matches the exact revision and rejects a concurrent edit without image cleanup', async () => {
  assert.deepEqual(await run('DELETE', {concurrent:true}), {status:409, calls:['write']});
  for (const version of [null, 123, '']) {
    assert.deepEqual(await run('DELETE', {version}), {status:400, calls:[]});
  }
});

test('invalid or unavailable cleanup never retries the mutation or widens the deletion', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  for (const lookup of [{data: [old, replacement.replace(shop, id)]}, {data: [old + '?x']}, {error: {code:'offline'}}]) {
    assert.deepEqual(await run('DELETE', {lookup}), {status: 200, calls: ['write', claim]});
  }
  assert.deepEqual(await run('PATCH', {outage: true}), {status: 200, calls: ['write', claim, ['remove', [old]]]});
  assert.equal(warn.mock.callCount(), 4);
});
