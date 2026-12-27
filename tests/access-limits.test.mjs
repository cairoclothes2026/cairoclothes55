import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { NextRequest } from 'next/server.js';

// Exercise the real handlers against a synthetic session client, never a live URL.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') {
      return { shortCircuit:true, url:'data:text/javascript,export const createSupabaseServerClient = () => globalThis.accessLimitFixture' };
    }
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts',import.meta.url).href,context);
    return next(name === 'next/server' ? 'next/server.js' : name,context);
  },
});
const stores = await import('../app/api/admin/store-applications/route.ts');
const shoppers = await import('../app/api/admin/shopper-accounts/route.ts');
const alerts = await import('../app/api/admin/photo-alerts/route.ts');
const clicks = await import('../app/api/product-click/route.ts');
const products = await import('../app/api/merchant/products/route.ts');
const addresses = await import('../app/api/merchant/store-address/route.ts');
hooks.deregister();

const origin = 'https://catalog.invalid';
const own = '01000000-0000-4000-8000-000000000002';
const foreign = '01000000-0000-4000-8000-000000000003';
const photo = { productId: own, failedAt: '2026-09-01T00:00:00.000Z' };
const shopper = { shopper_id:own, action:'restore' };
const store = { store_id:own, action:'restore' };
const bulk = { action:'approve_all_pending' };
function request(data,method='POST') {
  return new NextRequest(origin+'/api/local-fixture',{method,headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
}
function fixture(identity, role, status='active') {
  const events = [];
  const user = identity === 'visitor' ? null : { id:identity, user_metadata:{ role:'admin' } };
  globalThis.accessLimitFixture = {
    auth:{getUser:async()=>({data:{user},error:identity==='deleted' ? {code:'session_not_found'} : null})},
    rpc:async(name)=>{
      events.push(name);
      if(name==='is_platform_admin')return {data:role==='admin',error:null};
      return {data:{},error:null};
    },
    from(table) {
      const where={};
      events.push(table);
      return {
        select(){return this;},
        eq(k,v){where[k]=v;return this;},
        update(value){events.push(value);return this;},
        async maybeSingle(){
          if(table==='store_members'){
            assert.deepEqual(where,{store_id:where.store_id,profile_id:identity});
            return {data:where.store_id===own && role ? {member_role:role} : null};
          }
          assert.equal(table,'stores');
          assert.equal(where.id,own);
          return {data:{id:own,status}};
        },
      };
    },
  };
  return events;
}
test.afterEach(()=>{delete globalThis.accessLimitFixture;});

test('admin writes require both provider authentication and active database authorization',async()=>{
  for(const identity of ['visitor','deleted','shopper','manager','owner','suspended']){
    const events=fixture(identity,identity);
    const signedOut=identity==='visitor'||identity==='deleted';
    for(const [route,body] of [[stores,store],[stores,bulk],[shoppers,shopper],[alerts,photo]]){
      const res=await route.POST(request(body));
      assert.equal(res.status,signedOut?401:403);
      assert.equal(res.headers.has('x-cc-photo-alerts'),false);
    }
    assert.deepEqual(events,signedOut?[]:Array(4).fill('is_platform_admin'));
  }
});

test('admin limits are per verified account and action, never shared across reads or bulk controls',async()=>{
  const calls=fixture('first-admin','admin');
  for(const [route,body,limit] of [[stores,bulk,3],[stores,store,60],[shoppers,shopper,60],[alerts,photo,30]]){
    for(let i=0;i<limit;i++){
      const res=await route.POST(request(body));
      // Rechecks return an internal marker to the Worker, not success.
      if(route===alerts) assert.equal(res.headers.get('x-cc-photo-alerts'),'recheck');
      else assert.equal(res.status,200);
    }
    const length=calls.length;
    const res=await route.POST(request(body));
    assert.equal(res.status,429);
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert(Number(res.headers.get('retry-after'))>0);
    assert.equal(res.headers.has('x-cc-photo-alerts'),false);
    assert.deepEqual(calls.slice(length),['is_platform_admin']);
  }
  assert.equal((await alerts.GET()).status,200);
  fixture('second-admin','admin');
  assert.equal((await stores.POST(request(bulk))).status,200);
});

test('oversized admin JSON and click events are rejected before the business operation',async()=>{
  const calls=fixture('size-admin','admin');
  for(const [route,limit] of [[stores,4096],[shoppers,4096],[clicks,1024],[alerts,1024]]){
    const res=await route.POST(request('x'.repeat(limit)));
    assert.equal(res.status,413);
    assert.equal(res.headers.has('x-cc-photo-alerts'),false);
  }
  assert.deepEqual(calls,['is_platform_admin']);
});

test('the store address handler accepts managers and owners only on their own store',async()=>{
  for(const role of ['visitor','deleted','shopper','manager','owner','admin']){
    for(const store_id of [own,foreign]){
      const calls=fixture(role,role);
      const res=await addresses.PATCH(request({store_id,address_ar:'القاهرة'},'PATCH'));
      const ok=(role==='manager'||role==='owner') && store_id===own;
      assert.equal(res.status,ok?200:['visitor','deleted'].includes(role)?401:403);
      assert.deepEqual(calls.filter(x=>typeof x==='object'),ok?[{address_ar:'القاهرة'}]:[]);
    }
  }
});

test('inactive stores cannot change inventory even with a manager membership',async()=>{
  for(const status of ['paused','pending','rejected','deleted']){
    const calls=fixture('merchant','manager',status);
    const res=await products.DELETE(request({store_id:own,product_id:foreign,previous_updated_at:photo.failedAt},'DELETE'));
    assert.equal(res.status,409);
    assert.equal((await res.json()).error,'store_not_active');
    assert.deepEqual(calls,['store_members','stores']);
  }
});
