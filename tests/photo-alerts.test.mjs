import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import consumer from '../ops/silk-19/consumer.js';

// Exercise the route, admin-session check and deployment wrapper together.
// Only the session client, application dispatcher and bindings are fixtures.
const wrapper = new URL('../ops/silk-19/cc-release.js', import.meta.url).href;
const fixture = source => ({url:'data:text/javascript,' + encodeURIComponent(source), shortCircuit:true});
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') return fixture(
      'export const createSupabaseServerClient = () => globalThis.alertTestDb'
    );
    if (name === '@/lib/admin-session') return next(new URL('../lib/admin-session.ts', import.meta.url).href, context);
    if (name === '@/lib/store-request') return next(new URL('../lib/store-request.ts', import.meta.url).href, context);
    if (context.parentURL === wrapper && name === './silk-assets.js') return fixture('export default {}');
    if (context.parentURL === wrapper && name === './index.js') return fixture(
      'export default {fetch: (request,env) => env.handler(request)}'
    );
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const { GET, POST } = await import('../app/api/admin/photo-alerts/route.ts');
const { POST: productClick } = await import('../app/api/product-click/route.ts');
const { default: worker } = await import(wrapper);
hooks.deregister();
test.afterEach(() => { delete globalThis.alertTestDb; });

const path = '/api/admin/photo-alerts';
const marker = 'x-cc-photo-alerts';
const id = '01000000-0000-4000-8000-000000000001';
const otherId = '01000000-0000-4000-8000-000000000002';

test('release wrapper times actual localized section routes, excludes private URLs and scrubs path details',async()=>{
  const events=[];
  const env={handler:()=>new Response('<html/>',{headers:{'content-type':'text/html'}}),
    CC_PERF:{writeDataPoint:point=>events.push(point)}};
  for(const locale of ['ar','en']){
    for(const page of ['men','women','kids','locations','products','stores']){
      const route='/'+locale+'/'+page+(page==='locations'?'/example-private':'')+'?q=sensitive';
      const r=await worker.fetch(new Request('https://site.invalid'+route),env,{});
      assert.match(r.headers.get('server-timing'),/app;dur=/);
      assert.deepEqual(events.at(-1).blobs,['page','ok',page]);
    }
    const count=events.length;
    await worker.fetch(new Request('https://site.invalid/'+locale+'/account'),env,{});
    assert.equal(events.length,count);
  }
  assert.doesNotMatch(JSON.stringify(events),/example-private|sensitive/);
});

test('click route preserves the event, masks network identity and only returns a retry time for throttling',async t=>{
  const origin='https://site.invalid', old=process.env.CATALOG_CLICK_KEY;
  t.after(()=>{ if(old===undefined)delete process.env.CATALOG_CLICK_KEY; else process.env.CATALOG_CLICK_KEY=old; });
  process.env.CATALOG_CLICK_KEY='fixture';
  for(const code of [204,429,404,503]){
    const req=new Request(origin+'/api/product-click',{method:'POST',headers:{origin,'cf-connecting-ip':'192.0.2.1'},
      body:JSON.stringify({id,event:otherId})});
    req.nextUrl=new URL(req.url);
    globalThis.alertTestDb={rpc:async(name,args)=>{
      assert.equal(name,'record_catalog_click');
      assert.equal(args.p_event,otherId);
      assert.equal(args.p_product,id);
      assert.match(args.p_visitor,/^[a-f0-9]{64}$/);
      assert.equal(JSON.stringify(args).includes('192.0.2.1'),false);
      return {data:code};
    }};
    const response=await productClick(req);
    assert.equal(response.status,code);
    assert.equal(response.headers.has('retry-after'),code===429);
  }
});
const request = (route = path, method = 'GET') => new Request('https://site.invalid' + route, {
  method, headers: {[marker]:'allowed'},
});
const check = (response, status) => {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.has(marker), false);
};

test('a request header never replaces a signed-in user and affirmative admin RPC', async () => {
  let reads = 0;
  for (const [user, error, role, status] of [
    [null, null, true, 401], [{}, 'auth failed', true, 401],
    [{}, null, false, 403], [{}, null, 'true', 403], [{}, null, 'throw', 503],
  ]) {
    let checks = 0;
    globalThis.alertTestDb = {
      auth: {getUser: async () => ({data:{user}, error})},
      async rpc() { checks++; if (role === 'throw') throw Error('unavailable'); return {data:role}; },
    };
    const response = await worker.fetch(request(), {
      handler:GET, PHOTO_ALERTS:{list(){ reads++; return {keys:[]}; }},
    });
    check(response,status);
    assert.equal(checks, status === 401 ? 0 : 1);
    assert.equal(reads,0);
  }
});

test('admin reads one bounded list, keeps session headers and returns only valid IDs and times', async () => {
  const calls = [];
  globalThis.alertTestDb = {
    auth: {getUser:async () => ({data:{user:{id:'admin'}}})},
    async rpc(name) { calls.push(name); return {data:true}; },
  };
  const first = new Date(Date.now()-10000).toISOString(), second = new Date().toISOString();
  const env = {
    async handler(req) {
      const res = await GET();
      calls.push(req.headers.has(marker), res.headers.get(marker));
      res.headers.set('set-cookie','test=refreshed');
      res.headers.set('etag','"obsolete"');
      res.headers.set('content-length','13');
      return res;
    },
    PHOTO_ALERTS:{async list(options) {
      calls.push(options);
      return {keys:[
        {name:id,metadata:{failedAt:first,extra:'must not render'}},
        {name:'invalid',metadata:{failedAt:first}}, {name:otherId},
        {name:id,metadata:{failedAt:'yesterday'}}, {name:otherId,metadata:{failedAt:second}},
      ]};
    }},
  };
  const response = await worker.fetch(request(),env);
  check(response,200);
  assert.deepEqual(calls,['is_platform_admin',false,'allowed',{limit:100}]);
  assert.equal(response.headers.get('set-cookie'),'test=refreshed');
  assert.equal(response.headers.has('content-length'),false);
  assert.equal(response.headers.has('etag'),false);
  assert.deepEqual(await response.json(),{complete:true,alerts:[
    {productId:otherId,failedAt:second},{productId:id,failedAt:first},
  ]});
  env.PHOTO_ALERTS.list = () => { throw Error('storage details'); };
  const failed = await worker.fetch(request(),env);
  check(failed,503);
  assert.deepEqual(await failed.json(),{error:'service_unavailable'});
});

test('only the exact GET and an authorized 200 response can trigger a KV read', async () => {
  let reads = 0;
  for (const [route,method,status,signal] of [
    [path,'GET',200,''], [path,'GET',200,'other'], [path,'GET',403,'allowed'],
    [path,'HEAD',200,'allowed'],[path,'POST',200,'allowed'],[path+'/extra','GET',200,'allowed'],
  ]) {
    const response = await worker.fetch(request(route,method), {
      handler:() => new Response(null,{status,headers:{[marker]:signal}}),
      PHOTO_ALERTS:{list(){reads++;return {keys:[]};}},
    });
    check(response,status);
  }
  assert.equal(reads,0);
});

function verifyWrite(writes) {
  assert.equal(writes.length,1);
  const [key, value, options] = writes[0];
  const failedAt = new Date(options.metadata.failedAt).toISOString();
  assert(Math.abs(Date.now()-Date.parse(failedAt))<30000);
  assert.deepEqual([key,value,options],[id,'1',{expirationTtl:604800,metadata:{failedAt}}]);
}

test('producer records only failed sends for eligible published photos and never changes the save result', async () => {
  const writes = [], sends = [];
  const product = {id,images:['private fixture']};
  for (const [data,fail] of [[product,true],[product,false],[{...product,available:false},true],
    [{id,images:[]},true],[{...product,id:'bad'},true]]) {
    const tasks = [];
    const response = await worker.fetch(request('/api/merchant/products','POST'),{
      handler:()=>Response.json({product:data},{status:201}),
      PHOTO_JOBS:{send(payload){ sends.push(payload); if(fail)throw Error('send failed'); }},
      PHOTO_ALERTS:{put(...args){ writes.push(args); throw Error('KV offline'); }},
    },{waitUntil:task=>tasks.push(task)});
    assert.equal(response.status,201);
    assert.deepEqual(await response.json(),{product:data});
    await Promise.all(tasks);
  }
  assert.deepEqual(sends,[{id},{id}]);
  verifyWrite(writes);
});

test('only exhausted delivery failures are recorded, after retry, even when KV is unavailable', async t => {
  t.mock.method(console,'error',()=>{});
  const writes = [], events = [];
  const message = (attempts,productId=id) => ({attempts,body:{id:productId},ack(){events.push('ack');},retry(){events.push('retry');}});
  await consumer.queue({messages:[message(1),message(3),message(4),message(4,'bad')]},{
    STOREFRONT:{fetch(){throw Error('offline');}},
    PHOTO_ALERTS:{put(...args){events.push('put'); writes.push(args); throw Error('KV unavailable');}},
  });
  assert.deepEqual(events,['retry','retry','retry','put','ack']);
  verifyWrite(writes);
});

test('only new store applications post a private idempotent notification without contact information',async()=>{
  const sent=[],writes=[];
  for(const status of [201,200,400]){
    const tasks=[];
    const response=await worker.fetch(request('/api/stores','POST'),{
      handler:()=>Response.json({application:{id,status:'pending',phone:'private'}},{status}),
      PHOTO_JOBS:{send(body){sent.push(body)}}
    },{waitUntil:task=>tasks.push(task)});
    assert.equal(response.status,status);
    await Promise.all(tasks);
  }
  assert.equal(sent.length,1);
  const at=sent[0].at;
  assert.deepEqual(sent[0],{kind:'store-application',id,at});
  let ack=0;
  const message={body:sent[0],attempts:1,ack(){ack++},retry(){assert.fail()}};
  await consumer.queue({messages:[message,message]},{PHOTO_ALERTS:{put(...args){writes.push(args);}}});
  assert.equal(ack,2);
  assert.deepEqual(writes[0],writes[1]);
  assert.deepEqual(writes[0],['z:latest:'+(9999999999999-at),'1',{expiration:Math.floor(at/1000)+86400,metadata:{at}}]);
  const response=await worker.fetch(request(),{
    handler:()=>Response.json({},{headers:{[marker]:'allowed'}}),
    PHOTO_ALERTS:{list:()=>({keys:[{name:writes[0][0],metadata:{at}}]})}
  });
  assert.deepEqual(await response.json(),{alerts:[],lastApplication:at,complete:true});
});

test('timing endpoint accepts only anonymous bounded durations and fixed labels',async()=>{
  const points=[];
  const send=overrides=>worker.fetch(new Request('https://site.invalid/api/ui-timing',{method:'POST',
    headers:{Origin:'https://site.invalid','X-CC-Metric':'INP','X-CC-Time':'176','X-CC-Screen':'mobile',...overrides}}),
    {CC_PERF:{writeDataPoint(point){points.push(point)}}});
  for(const input of [{Origin:'https://other.invalid'},{'X-CC-Time':'8e9'},{'X-CC-Metric':'raw-input'},{'X-CC-Screen':'other'}])
    assert.equal((await send(input)).status,400);
  assert.equal((await send({})).status,204);
  assert.deepEqual(points,[{indexes:['INP'],blobs:['INP','mobile'],doubles:[176,0,0]}]);
});

test('a recheck requires an authenticated admin, trusted origin and exact current failure',async()=>{
  let admin=false, recent=false;
  const sent=[], failedAt=new Date().toISOString();
  globalThis.alertTestDb={
    auth:{getUser:async()=>({data:{user:{id:otherId}}})}, rpc:async()=>({data:admin}),
  };
  const run=(time=failedAt,origin='https://site.invalid')=>worker.fetch(new Request('https://site.invalid'+path,{
    method:'POST',headers:{origin,[marker]:'recheck','content-type':'application/json'},
    body:JSON.stringify({productId:id,failedAt:time}),
  }),{handler:POST,PHOTO_JOBS:{send:body=>sent.push(body)},PHOTO_ALERTS:{
    getWithMetadata:key=>{assert.equal(key,id);return {metadata:{failedAt}};},
    get:()=>recent,put:(key,v,options)=>{assert.equal(options.expirationTtl,300);recent=true;},
  }},{});
  check(await run(),403);
  admin=true;
  check(await run(failedAt,'https://elsewhere.invalid'),403);
  check(await run('bad'),400);
  check(await run(new Date(Date.now()-60000).toISOString()),409);
  assert.deepEqual(sent,[]);
  check(await run(),202);
  check(await run(),429);
  assert.deepEqual(sent,[{id,gallery:true}]);
});

test('detached image cleanup failures are recorded separately and never replay deletes',async()=>{
  const tasks=[], writes=[];
  const res=await worker.fetch(request('/api/merchant/products','DELETE'),{
    handler:()=>Response.json({deleted:true},{headers:{'x-cc-cleanup-failed':id}}),
    PHOTO_ALERTS:{put:(...args)=>writes.push(args)},
  },{waitUntil:t=>tasks.push(t)});
  await Promise.all(tasks);
  assert.deepEqual(await res.json(),{deleted:true});
  assert.equal(res.headers.has('x-cc-cleanup-failed'),false);
  assert.equal(writes[0][0],'cleanup:'+id);
  assert.equal(writes[0][2].expirationTtl,604800);
  const alert=await worker.fetch(request(),{
    handler:()=>Response.json({},{headers:{[marker]:'allowed'}}),
    PHOTO_ALERTS:{list:()=>({keys:[{name:writes[0][0],metadata:writes[0][2].metadata}]})},
  });
  assert.deepEqual((await alert.json()).alerts,[{productId:id,cleanup:true,...writes[0][2].metadata}]);
});
