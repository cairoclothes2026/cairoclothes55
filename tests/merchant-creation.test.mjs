import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') {
      const client = 'export const createSupabaseServerClient = () => globalThis.creationDb';
      return { url: 'data:text/javascript,' + encodeURIComponent(client), shortCircuit: true };
    }
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const { POST } = await import('../app/api/merchant/products/route.ts');
hooks.deregister();

const shop = '10000000-0000-4000-8000-000000000001';
const key = '20000000-0000-4000-8000-000000000002';
const other = '30000000-0000-4000-8000-000000000003';
const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDDsAAAAASUVORK5CYII=', 'base64');

async function submit(requestKey=key, store=shop) {
  const nextUrl = new URL('https://shop.invalid/api/merchant/products');
  const body = new FormData();
  body.set('product', JSON.stringify({
    store_id: store, name_ar:'قميص', name_en:'Shirt', category:'men', price_egp:150,
    attributes:{piece_type:'Shirt', color:'White', pattern:'Solid', fabric:'Cotton'},
  }));
  body.set('image', new Blob([bytes], {type:'image/png'}), 'photo.png');
  const request = new Request(nextUrl, {method:'POST', headers:{origin:nextUrl.origin,...(requestKey == null ? {} : {'Idempotency-Key':requestKey})}, body});
  return POST(Object.assign(request, {nextUrl}));
}

function fixture(t) {
  const creations = new Map();
  const objects = new Set();
  const state = {actor:'owner', role:'owner', attempts:0, uploads:0, claims:[], objects, creations};
  globalThis.creationDb = {
    auth: { getUser: async () => ({ data: { user: { id:state.actor } } }) },
    from(table) {
      const filters = {};
      return {
        select() { return this; }, eq(field, value) { filters[field] = value; return this; }, not() { return this; },
        limit() { return {data:state.full ? [{images:Array(20).fill('full')}] : []}; },
        async maybeSingle() {
          if (table === 'store_members') return {data:{member_role:state.role}};
          if (table === 'stores') return {data:{id:filters.id,status:'active'}};
          throw new Error('unexpected lookup');
        },
      };
    },
    rpc(name, args) {
      if (name === 'reserve_merchant_product_write') { state.attempts++; return {data:0}; }
      if (name === 'request_failed_upload_cleanup') { state.claims.push(args.p_path); return {data:true}; }
      assert.equal(name, 'merchant_create_product');
      const id = [state.actor, args.p_store_id, args.p_request_id].join('/');
      return {
        select() { return this; },
        async maybeSingle() {
          if (!args.p_product) {
            if (state.lookupFailure) return {error:state.lookupFailure};
            return {data:creations.get(id) ?? null};
          }
          if (state.failure) return state.failure;
          if (creations.has(id)) return {data:null,status:200};
          creations.set(id, {id:crypto.randomUUID(), ...args.p_product});
          if (state.disconnect) throw new Error('lost database response');
          return {data:creations.get(id),status:200};
        },
      };
    },
    storage: { from() {
      return {
        async upload(path, _image, options) {
          state.uploads++;
          assert.equal(options.upsert,false);
          if (objects.has(path)) return {error:{status:400,statusCode:'409'}};
          objects.add(path);
          if (state.uploadInterrupted) throw new Error('lost storage response');
          return {};
        },
        getPublicUrl(path) { return {data:{publicUrl:'https://storage.invalid/'+path}}; },
        async remove(paths) { for (const path of paths) objects.delete(path); },
      };
    } },
  };
  t.after(() => { delete globalThis.creationDb; });
  return state;
}

test('a lost response replays before quota, rate limiting, or another upload', async t => {
  const state = fixture(t);
  state.disconnect = true;
  assert.equal((await submit()).status,503);
  state.disconnect = false;
  state.full = true;
  const retry = await submit(key.toUpperCase());
  assert.equal(retry.status,200);
  assert.equal(retry.headers.get('x-cc-photo-job'),'skip');
  assert.deepEqual(await retry.json(), {product:[...state.creations.values()][0]});
  assert.equal(state.uploads,1);
  assert.equal(state.attempts,1);
  assert.equal(state.creations.size,1);
  assert.deepEqual(state.claims,[]);
});

test('overlapping saves and interrupted Storage responses use one object without overwriting it', async t => {
  const state = fixture(t);
  state.uploadInterrupted = true;
  assert.equal((await submit()).status,503);
  state.uploadInterrupted = false;
  const results = await Promise.all([submit(),submit()]);
  assert.deepEqual(results.map(r => r.status).sort(),[200,201]);
  assert.equal(results.find(r => r.status===200).headers.get('x-cc-photo-job'),'skip');
  assert.equal(results.find(r => r.status===201).headers.has('x-cc-photo-job'),false);
  assert.deepEqual(await results[0].json(),await results[1].json());
  assert.equal(state.creations.size,1);
  assert.equal(state.objects.size,1);
  assert.deepEqual(state.claims,[]);
  const [path] = state.objects;
  assert.match(path.slice(shop.length+1),/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.png$/);
  assert.ok(path.startsWith(shop+'/') && !path.includes(key));
});

test('a new action, store or manager has an independent listing and upload', async t => {
  const state = fixture(t);
  for (const [request, store] of [[key,shop],[other,shop],[key,other]]) {
    assert.equal((await submit(request,store)).status,201);
  }
  state.actor = 'manager';
  assert.equal((await submit()).status,201);
  assert.equal(state.objects.size,4);
  assert.equal(state.creations.size,4);
});

test('malformed, unauthorized, deleted and unknown requests fail before uploading', async t => {
  const state = fixture(t);
  assert.equal((await submit('bad-key')).status,400);
  state.role = 'shopper';
  assert.equal((await submit()).status,403);
  state.role = 'owner';
  state.lookupFailure = {message:'product_deleted'};
  assert.equal((await submit()).status,409);
  state.lookupFailure = {message:'offline'};
  assert.equal((await submit()).status,503);
  assert.equal(state.attempts,0);
  assert.equal(state.uploads,0);
});

test('cleanup requires a confirmed rejection and a path uploaded by this attempt', async t => {
  const state = fixture(t);
  state.failure = {status:503,error:{code:'unavailable'}};
  assert.equal((await submit()).status,503);
  state.failure = {status:409,error:{code:'23514',message:'store_image_limit'}};
  assert.equal((await submit()).status,409);
  assert.deepEqual(state.claims,[]);
  assert.equal((await submit(other)).status,409);
  assert.equal(state.claims.length,1);
  assert.equal(state.objects.size,1);
});

test('unkeyed legacy creates must reload before any upload', async t => {
  const state=fixture(t);
  const response=await submit(null);
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{error:'refresh_required'});
  assert.equal(state.uploads,0);
  assert.equal(state.creations.size,0);
});
