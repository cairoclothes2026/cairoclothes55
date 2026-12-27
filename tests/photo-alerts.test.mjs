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
    if (context.parentURL === wrapper && name === './silk-assets.js') return fixture('export default {}');
    if (context.parentURL === wrapper && name === './index.js') return fixture(
      'export default {fetch: (request,env) => env.handler(request)}'
    );
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const { GET, POST } = await import('../app/api/admin/photo-alerts/route.ts');
const { default: worker } = await import(wrapper);
hooks.deregister();
test.afterEach(() => { delete globalThis.alertTestDb; });

const path = '/api/admin/photo-alerts';
const marker = 'x-cc-photo-alerts';
const id = '01000000-0000-4000-8000-000000000001';
const otherId = '01000000-0000-4000-8000-000000000002';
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
  assert.deepEqual(await response.json(),{alerts:[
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

test('producer records only failed sends for eligible published photos and never changes the save result', async t => {
  const log = t.mock.method(console, 'error', () => {});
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
  assert.equal(writes.length,1);
  const timestamp = writes[0][0].split(':')[1];
  assert(Math.abs(Date.now()-Number(timestamp)) < 30000);
  assert.deepEqual(writes[0],['!photo:'+timestamp+':'+id,'1',{expirationTtl:604800}]);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[[{event:'photo_handoff_unconfirmed',productId:id}]]);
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
  assert.deepEqual(writes[0],['z:application:'+id,'1',{expiration:Math.floor(at/1000)+86400,metadata:{at}}]);
  const response=await worker.fetch(request(),{
    handler:()=>Response.json({},{headers:{[marker]:'allowed'}}),
    PHOTO_ALERTS:{list:()=>({keys:[{name:writes[0][0],metadata:{at}}]})}
  });
  assert.deepEqual(await response.json(),{alerts:[],lastApplication:at});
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

const retryRequest = (headers={}, route=path) => new Request('https://site.invalid'+route,{
  method:'POST', headers:{origin:'https://site.invalid','content-type':'application/json',[marker]:'retry',...headers},
  body:JSON.stringify({id:otherId,kind:'check-release',extra:'never enqueue from request'}),
});
function authorizeAdmin(user={}, role=true) {
  globalThis.alertTestDb = {
    auth:{getUser:async()=>({data:{user}})},
    rpc:async name => ({data:name==='is_platform_admin' && role}),
  };
}

test('retry rejects spoofed markers, alternate paths, cross-origin calls and non-admin sessions without KV access', async () => {
  let reads=0;
  const env = {handler:POST,PHOTO_ALERTS:{list(){ reads++; return {keys:[]}; }}};
  for (const [user,role,status] of [[null,true,401],[{},false,403],[{},'true',403]]) {
    authorizeAdmin(user,role);
    check(await worker.fetch(retryRequest(),env),status);
  }
  authorizeAdmin();
  for (const [headers,status] of [
    [{origin:'https://other.invalid'},403],[{origin:'null'},403],[{'sec-fetch-site':'same-site'},403],
    [{'sec-fetch-site':'cross-site'},403],[{'content-type':'text/plain'},415],
  ]) check(await worker.fetch(retryRequest(headers),env),status);
  check(await worker.fetch(retryRequest({},path+'/other'),env),204);
  env.handler=GET;
  check(await worker.fetch(retryRequest(),env),200);
  env.handler=()=>new Response(null,{status:204,headers:{[marker]:'retry'}});
  check(await worker.fetch(request(),env),204);
  assert.equal(reads,0);
});

test('failure before enqueue is durable before returning, visible to admins, and replayed only by explicit POST', async () => {
  authorizeAdmin();
  let offline=true;
  const messages=[], records=new Map(), events=[];
  const env={
    handler:()=>Response.json({product:{id,images:['private URL']}},{status:201}),
    PHOTO_JOBS:{async send(body){
      if(offline)throw Error('not for logs');
      events.push('queue'); messages.push(body);
    }},
    PHOTO_ALERTS:{
      async put(name,value,options){records.set(name,{name,value,options});},
      async list({prefix='',limit}){return {keys:[...records.values()].filter(k=>k.name.startsWith(prefix)).slice(0,limit)};},
      async delete(name){events.push('delete');records.delete(name);},
    },
  };
  const response=await worker.fetch(request('/api/merchant/products','POST'),env);
  assert.equal(response.status,201);
  assert.equal(records.size,1);
  assert(!JSON.stringify([...records]).includes('private URL'));
  const [key] = records.keys();
  const at = Number(key.split(':')[1]);
  records.set(id,{name:id,metadata:{failedAt:new Date(at-1000).toISOString()}});
  env.handler=GET;
  const initial=await worker.fetch(request(),env);
  check(initial,200);
  assert.deepEqual(await initial.json(),{alerts:[
    {productId:id,failedAt:new Date(at).toISOString(),pending:true},
    {productId:id,failedAt:new Date(at-1000).toISOString()},
  ]});
  assert.deepEqual(events,[]);
  offline=false;
  env.handler=async req=>{
    assert(!req.headers.has(marker));
    const allowed=await POST(req);
    allowed.headers.set('Set-Cookie','admin=test');
    return allowed;
  };
  const retried=await worker.fetch(retryRequest(),env);
  check(retried,200);
  assert.equal(retried.headers.get('set-cookie'),'admin=test');
  assert.deepEqual(await retried.json(),{queued:1,incomplete:false});
  assert.deepEqual(messages,[{id}]);
  assert.deepEqual(events,['queue','delete']);
  assert.deepEqual([...records.keys()],[id]);
  const duplicate=await worker.fetch(retryRequest(),env);
  check(duplicate,429);
  assert(Number(duplicate.headers.get('retry-after'))>0);
  assert.equal(messages.length,1);
});

test('a rejected application handoff keeps only a dashboard notification',async()=>{
  const tasks=[],writes=[];
  const result=await worker.fetch(request('/api/stores','POST'),{
    handler:()=>Response.json({application:{id,status:'pending',phone:'private'}},{status:201}),
    PHOTO_JOBS:{async send(){throw Error('offline')}},
    PHOTO_ALERTS:{put(...args){writes.push(args)}}
  },{waitUntil:task=>tasks.push(task)});
  await Promise.all(tasks);
  assert.equal(result.status,201);
  assert.equal(writes.length,1);
  const at=writes[0][2].metadata.at;
  assert.deepEqual(writes[0],['z:application:'+id,'1',{expiration:Math.floor(at/1000)+86400,metadata:{at}}]);
});

test('repeated faults yield a bounded, aggregate notice behind the admin check',async t=>{
  t.mock.method(console,'error',()=>{});
  const tasks=[],keys=[];
  const env={handler:()=>new Response('',{status:503}),PHOTO_ALERTS:{
    put(name,value,opts){keys.push({name,metadata:opts.metadata});assert.equal(opts.expirationTtl,3600)},
    list(){return {keys}}
  }};
  for(let n=0;n<9;n++)await worker.fetch(request('/ar/stores'),env,{waitUntil:task=>tasks.push(task)});
  await Promise.all(tasks);
  assert.equal(keys.length,1);
  assert.equal(keys[0].name,'!incident:page');
  env.handler=()=>Response.json({},{headers:{[marker]:'allowed'}});
  const r=await worker.fetch(request(),env);
  assert.deepEqual(await r.json(),{alerts:[],incident:{kind:'page',at:keys[0].metadata.at}});
});

test('layout shift is unitless and public metrics cover real discovery routes only', async () => {
  const points=[];
  const env={handler:()=>new Response('ok',{headers:{'Content-Type':'text/html'}}),CC_PERF:{writeDataPoint:point=>points.push(point)}};
  const response=await worker.fetch(new Request('https://site.invalid/api/ui-timing',{method:'POST',
    headers:{Origin:'https://site.invalid','X-CC-Metric':'CLS','X-CC-Time':'57','X-CC-Screen':'mobile'}}),env);
  assert.equal(response.status,204);
  assert.deepEqual(points.pop().doubles,[0.057,0,0]);
  for(const url of ['/','/ar/men','/en/women','/en/kids','/ar/locations/test','/ar/online-stores','/en/stores/test']){
    const page=await worker.fetch(request(url),env);
    assert.match(page.headers.get('server-timing'),/^app;dur=/);
    assert.deepEqual(points.pop().blobs,['page','ok']);
  }
  for(const url of ['/en/login','/ar/admin','/ar/store-dashboard'])await worker.fetch(request(url),env);
  assert.equal(points.length,0);
  await worker.fetch(request('/api/catalog/page','POST'),env);
  assert.deepEqual(points.pop().blobs,['catalog','ok']);
  env.handler=()=>{throw Error('offline')};
  await assert.rejects(worker.fetch(request('/api/merchant/products','PATCH'),env));
  assert.deepEqual(points.pop().blobs,['product-write','error']);
});

test('application notices survive a backlog of photo alerts',async()=>{
  const at=Date.now();
  const env={handler:()=>Response.json({},{headers:{[marker]:'allowed'}}),PHOTO_ALERTS:{
    async list({prefix}){
      if(prefix==='z:application:')return {keys:[{name:prefix+id,metadata:{at}}]};
      return {list_complete:false,keys:Array.from({length:100},()=>({name:id,metadata:{failedAt:new Date(at).toISOString()}}))};
    }
  }};
  const data=await (await worker.fetch(request(),env)).json();
  assert.equal(data.lastApplication,at);
  assert.equal(data.alerts.length,100);
});
