import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const client = 'export const createSupabaseServerClient = () => globalThis.merchantTestDb';
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') {
      return { url: 'data:text/javascript,' + encodeURIComponent(client), shortCircuit: true };
    }
    if (name.startsWith('@/lib/')) return next(new URL(name.slice(2) + '.ts', root).href, context);
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const { POST, PATCH } = await import('../app/api/merchant/products/route.ts');
hooks.deregister();

const shop = '00000000-0000-4000-8000-000000000010';
const id = '00000000-0000-4000-8000-000000000020';
const revision = '2026-12-26T10:11:12.123456+00:00';
const draft = {
  previous_updated_at: revision,
  store_id: shop, product_id: id, name_ar: 'قميص', name_en: 'Shirt', category: 'men',
  price_egp: 150, attributes: {piece_type: 'Shirt', color: 'White', pattern: 'Solid', fabric: 'Cotton'},
};

function fixture(t, { wait = 17, error = null, role = 'owner', atLimit = false,
  failure = null, cleanup = false, loseRace = false } = {}) {
  const calls = [];
  const product = { id, updated_at: revision, images: ['old'], available:true, active:true, price_egp: 100, discount_percent: 0 };
  globalThis.merchantTestDb = {
    auth: { getUser: async () => ({ data: { user: { id: 'merchant' } } }) },
    from(table) {
      return {
        select() { return this; }, eq(key, value) { if (loseRace && key === 'updated_at') this.version = value; return this; }, not() { return this; },
        limit() { return { data: atLimit ? [{ images: Array(20).fill('full') }] : [] }; },
        update() { calls.push('update'); return this; },
        insert() { calls.push('insert'); return this; },
        async single() { return failure ?? { data: product }; },
        async maybeSingle() {
          if (table === 'store_members') return { data: { member_role: role } };
          if (table === 'stores') return { data: { id: shop, status: 'active' } };
          if (loseRace && this.version === revision) return { data: null, status: 200 };
          return { data: product };
        },
      };
    },
    rpc(name, params) {
      if (name === 'merchant_create_product') {
        return {select(){return this;}, async maybeSingle(){
          if (!params.p_product) return {data:null};
          calls.push('insert');
          return failure ?? {data:{...product,images:params.p_product.images}};
        }};
      }
      calls.push([name, params]);
      if (name === 'request_failed_upload_cleanup') {
        if (cleanup instanceof Error) return Promise.reject(cleanup);
        return {data: cleanup};
      }
      return {data: wait, error};
    },
    storage: { from() {
      calls.push('storage');
      return {
        async upload(path) { calls.push('upload'); assert.ok(path.startsWith(shop + '/')); return {}; },
        async remove(paths) { calls.push(['remove', paths]); return {}; },
        getPublicUrl(path) { return { data: { publicUrl: 'https://storage.invalid/' + path } }; },
      };
    } },
  };
  t.after(() => { delete globalThis.merchantTestDb; });
  return calls;
}

async function save({ upload = false, input = draft, create = false, bytes = 'mock' } = {}) {
  const url = new URL('https://shop.invalid/api/merchant/products');
  let body = JSON.stringify(input);
  if (upload) {
    const form = new FormData();
    form.set('product', body);
    // Default bytes would fail content inspection if the limiter did not run first.
    form.set('image', new Blob([bytes], {type: 'image/png'}), 'photo.png');
    body = form;
  }
  const req = new Request(url, {method: create ? 'POST' : 'PATCH', headers: {origin: url.origin, ...(create ? {'Idempotency-Key':crypto.randomUUID()} : {})}, body});
  return (create ? POST : PATCH)(Object.assign(req, { nextUrl: url }));
}

test('new photos, replacements and full edits respect Retry-After and never write when refused', async t => {
  const calls = fixture(t);
  for (const [create, upload] of [[true,true], [false,true], [false,false]]) {
    const r = await save({ create, upload });
    assert.equal(r.status, 429);
    assert.equal(r.headers.get('retry-after'), '17');
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await r.json(), {error: 'product_write_rate_limit', retry_after: 17});
    assert.deepEqual(calls.splice(0), [['reserve_merchant_product_write', {p_store_id: shop, p_upload: upload}]]);
  }
});

test('exhausted image quota and invalid forms never spend an attempt', async t => {
  const calls = fixture(t, {atLimit: true});
  assert.equal((await save({upload:true, create:true})).status, 409);
  assert.equal((await save({input: {...draft, price_egp: ''}})).status, 400);
  assert.deepEqual(calls, []);
});

test('only authorized managers can reserve an attempt', async t => {
  const calls = fixture(t, {role: 'editor'});
  assert.equal((await save()).status, 403);
  assert.deepEqual(calls, []);
});

test('an invalid limiter response is not a write authorization', async t => {
  for (const wait of [null, '0', -1, 61, 0.2]) {
    const calls = fixture(t, {wait});
    assert.equal((await save()).status, 503);
    assert.equal(calls.length, 1);
  }
  const calls = fixture(t, {wait:0, error:{code:'42501'}});
  assert.equal((await save()).status, 403);
  assert.equal(calls.length, 1);
});

test('normal edits can resume and quick price changes do not consume an upload slot', async t => {
  const calls = fixture(t, {wait:0});
  assert.equal((await save()).status, 200);
  assert.deepEqual(calls.splice(0), [['reserve_merchant_product_write', {p_store_id: shop, p_upload:false}], 'storage', 'update']);
  assert.equal((await save({ input:{...draft, previous_updated_at:undefined, action:'price', previous_price_egp:100} })).status, 200);
  assert.deepEqual(calls, ['update']);
});

test('only edits without a photo or visibility change skip photo preparation', async t => {
  fixture(t, {wait:0});
  const quick = await save({input:{...draft,action:'price',previous_price_egp:100}});
  const edit = await save();
  const visibility = await save({input:{...draft,available:false}});
  assert.equal(quick.headers.get('x-cc-photo-job'),'skip');
  assert.equal(edit.headers.get('x-cc-photo-job'),'skip');
  assert.equal(visibility.status,200);
  assert.equal(visibility.headers.has('x-cc-photo-job'),false);
});

test('a normal photo submission and a replacement each reserve exactly one upload before storage', async t => {
  const calls = fixture(t, {wait:0});
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDDsAAAAASUVORK5CYII=', 'base64');
  for (const create of [true, false]) {
    const r = await save({create, upload:true, bytes, input: create ? {...draft, previous_updated_at: undefined} : draft});
    assert.equal(r.status, create ? 201 : 200);
    assert.equal(r.headers.has('x-cc-photo-job'),false);
    assert.deepEqual(calls.splice(0), [
      ['reserve_merchant_product_write', {p_store_id: shop, p_upload:true}],
      'storage', 'upload', create ? 'insert' : 'update',
    ]);
  }
});

test('a full replacement reserve gets a distinct conflict without deleting files on storage errors', async t => {
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDDsAAAAASUVORK5CYII=', 'base64');
  for (const stored of [21,22]) {
    const calls = fixture(t, {wait:0});
    const db = globalThis.merchantTestDb;
    const originalRpc = db.rpc;
    db.rpc = (name, params) => name === 'owner_photo_summary'
      ? {data:{stored, unlinked:stored - 20, review:0}} : originalRpc(name, params);
    db.storage.from = () => ({ upload: async () => ({error:{status:403}}) });
    const result = await save({upload:true,bytes});
    assert.equal(result.status,stored === 22 ? 409 : 502);
    assert.equal((await result.json()).error,stored === 22 ? 'store_storage_full' : 'image_upload_failed');
    assert.deepEqual(calls,[['reserve_merchant_product_write',{p_store_id:shop, p_upload:true}]]);
  }
});

test('admission rejects a third multipart request before reading its body and releases capacity on parse failure', async t => {
  fixture(t);
  const url = new URL('https://shop.invalid/api/merchant/products');
  const bodies = [];
  const submit = () => {
    const request = new Request(url, {
      method:'PATCH', headers:{origin:url.origin, 'Content-Type':'multipart/form-data; boundary=test'},
      body:new ReadableStream({start(controller){bodies.push(controller);}}), duplex:'half',
    });
    return [request, PATCH(Object.assign(request, {nextUrl:url}))];
  };
  const first = submit(), second = submit(), [untouched, third] = submit();
  const denied = await third;
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get('Retry-After'),'3');
  assert.equal(untouched.bodyUsed,false);
  for (const body of bodies) body.close();
  assert.equal((await first[1]).status,400);
  assert.equal((await second[1]).status,400);
  const next = await save({upload:true});
  assert.equal(next.headers.get('Retry-After'),'17');
});

test('cleanup uses a specific server claim only after a definite product rejection', async t => {
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDDsAAAAASUVORK5CYII=', 'base64');
  for (const [status, cleanup] of [[409,true],[409,false],[409,new Error('unavailable')],[408,true],[503,true],[0,true]]) {
    const failure = { status, data:null, error:{code:'23514',message:'store_image_limit'} };
    const calls = fixture(t, {wait:0, failure, cleanup});
    const response = await save({create:true,upload:true,bytes});
    assert.equal(response.status,status === 409 ? 409 : 503);
    const claim = calls.find(entry => entry[0] === 'request_failed_upload_cleanup');
    const removals = calls.filter(entry => entry[0] === 'remove');
    if (status === 409) {
      assert.equal(claim[1].p_store_id, shop);
      assert.ok(claim[1].p_path.startsWith(shop + '/'));
      assert.ok(claim[1].p_path.endsWith('.png'));
      assert.deepEqual(removals, cleanup === true ? [['remove', [claim[1].p_path]]] : []);
    } else {
      assert.equal(claim, undefined);
      assert.deepEqual(removals, []);
    }
  }
});

test('unrounded sales never consume quota or write through either editor', async t => {
  const calls = fixture(t, {wait:0});
  for (const input of [
    {...draft, price_egp:21}, {...draft, price_egp:500, discount_percent:15},
    {...draft, price_egp:450.001}, {...draft, price_egp:450, discount_percent:0.001},
    {...draft, action:'price', price_egp:199, previous_price_egp:100},
  ]) {
    assert.equal((await save({input})).status,400);
  }
  assert.equal((await save({input:{...draft,price_egp:21},create:true,upload:true})).status,400);
  assert.deepEqual(calls, []);
});

test('verified 15 percent sale of 430 EGP proceeds to the normal limiter', async t => {
  const calls = fixture(t);
  assert.equal((await save({input:{...draft,price_egp:505.88,discount_percent:15}})).status,429);
  assert.deepEqual(calls, [['reserve_merchant_product_write', {p_store_id:shop,p_upload:false}]]);
});

test('edits reject noncanonical or unrelated photo links before quota or storage', async t => {
  const before = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origin = 'https://catalogtest.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_URL = origin;
  t.after(() => {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = before;
  });
  const calls = fixture(t);
  const photo = origin + '/storage/v1/object/public/product-images/' + shop + '/' + id + '.jpg';
  for (const image_url of [photo + '?share=sample', photo.replace(shop, id),
    photo.replace('.jpg', '.txt'), photo.replace(origin, 'https://other.invalid'),
    photo.replace(origin, origin + ':443')]) {
    const response = await save({ input: { ...draft, image_url } });
    assert.equal(response.status, 400);
  }
  assert.deepEqual(calls, []);
  assert.equal((await save({ input: { ...draft, image_url: photo } })).status, 429);
  assert.equal(calls.length, 1);
});

test('sale confirmation rejects a discount changed after the preview', async t => {
  const calls = fixture(t, {wait:0});
  const result = await save({input:{...draft,action:'price',previous_price_egp:100,previous_discount_percent:20}});
  assert.equal(result.status,409);
  assert.equal(calls.includes('update'),false);
});

test('full edits require the revision from the open form and reject stale microseconds before quota or storage', async t => {
  const calls = fixture(t, {wait:0});
  for (const previous_updated_at of [undefined, null, 123, '']) {
    const result = await save({input:{...draft,previous_updated_at}});
    assert.equal(result.status,400);
    assert.equal((await result.json()).error,'missing_product_revision');
  }
  for (const upload of [false,true]) {
    const result = await save({upload,input:{...draft, previous_updated_at:'2026-12-26T10:11:12.123455+00:00'}});
    assert.equal(result.status,409);
    assert.deepEqual(await result.json(),{error:'product_changed'});
  }
  assert.deepEqual(calls,[]);
});

test('a concurrent save during image upload only cleans up the uncommitted new path after a claim', async t => {
  const calls = fixture(t, {wait:0,cleanup:true,loseRace:true});
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDDsAAAAASUVORK5CYII=', 'base64');
  const result = await save({upload:true,bytes});
  assert.equal(result.status,409);
  assert.deepEqual(await result.json(), {error:'product_changed'});
  assert.equal(calls.includes('upload'),true);
  const claim = calls.find(entry => entry[0] === 'request_failed_upload_cleanup');
  assert.ok(claim[1].p_path.startsWith(shop + '/'));
  assert.deepEqual(calls.filter(entry => entry[0] === 'remove'), [['remove', [claim[1].p_path]]]);
  assert.ok(!calls.some(entry => entry[0] === 'list_detached_product_images'));
});
