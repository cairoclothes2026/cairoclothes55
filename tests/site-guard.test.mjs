import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { guardRequest, guardResponse, wrapSite } from '../ops/silk-19/guard.js';
const site='https://shop.invalid';
const req=(path,method='GET',headers={})=>new Request(site+path,{method,headers});
const write={origin:site,'content-type':'application/json'};
const product='/api/merchant/products';
test('private redirects and API responses prohibit indexing, referrers and shared cache reuse', async () => {
  for (const path of ['/ar/admin','/en/account','/auth/callback','/en/reset-password',
    '/ar/store-dashboard','/en/favorites','/api/admin/photo-alerts','/api/merchant/products']) {
    const response = await guardResponse(req(path),new Response(null, {status:302,headers:{
      Location:'/ar/login','CDN-Cache-Control':'public','Cloudflare-CDN-Cache-Control':'public',
    }}));
    assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
    assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    assert(!response.headers.has('CDN-Cache-Control') && !response.headers.has('Cloudflare-CDN-Cache-Control'));
  }
  for (const path of ['/','/ar/products/example','/en/stores','/ar/subscriptions','/en/join-store']) {
    assert.equal((await guardResponse(req(path),new Response())).headers.has('X-Robots-Tag'),false);
  }
});
test('public catalog bursts never block unrelated operations or capture request contents', async () => {
  let now = Date.now();
  const events = [];
  const worker = wrapSite({ fetch: async () => new Response(null, { status: 204 }) }, () => now);
  const submit = path => worker.fetch(req(path, 'POST', write), { CC_PERF: { writeDataPoint: e => events.push(e) } });
  const path = '/api/catalog/page';
  for (let i = 0; i < 96; i++) assert.equal((await submit(path)).status, 204);
  const wait = await submit(path + '/?q=private');
  assert.equal(wait.status, 429);
  assert.equal(wait.headers.get('Retry-After'), '1');
  assert.equal((await submit(product)).status, 204);
  assert.equal((await submit('/api/ui-timing')).status, 204);
  assert.equal(JSON.stringify(events).includes('private'), false);
  assert.deepEqual(events.map(e => e.blobs), [['api-failure','catalog']]);
  now += 1000;
  assert.equal((await submit(path)).status, 204);
});

test('catalog outages emit one aggregate signal and cool down independently of analytics failures', async () => {
  let now = Date.now();
  const incidents = [];
  const worker = wrapSite({ fetch: async () => new Response(null, { status: 503 }) }, () => now);
  const env = { CC_PERF: { writeDataPoint(e) {
    if (e.indexes[0] === 'catalog') incidents.push(e);
    throw Error('unavailable');
  } } };
  const fail = () => worker.fetch(req('/api/catalog/page', 'POST', write), env);
  for (let i = 0; i < 4; i++) await fail();
  now += 60_000;
  assert.equal((await fail()).status, 503);
  assert.equal(incidents.length, 0);
  for (let i = 0; i < 15; i++) await fail();
  assert.deepEqual(incidents.map(e => e.blobs), [['catalog', 'repeated_failures']]);
  now += 300_000;
  for (let i = 0; i < 5; i++) await fail();
  assert.equal(incidents.length, 2);
});
test('denial diagnostics are sampled, anonymous and independent of the actual denial', async () => {
  let time = 0;
  const events = [];
  const worker = wrapSite({fetch: async () => new Response(null, {status:403})}, () => time);
  const env = {CC_PERF:{writeDataPoint: point => events.push(point)}};
  const attempt = () => worker.fetch(req('/api/admin/home-campaign?omitted=1'), env);
  for (let index = 0; index < 8; index++) assert.equal((await attempt()).status, 403);
  assert.deepEqual(events, [{indexes:['api-denial'],blobs:['api-denial','admin'],doubles:[0,403,0]}]);
  time = 60_000;
  await attempt();
  assert.equal(events.length, 2);
  env.CC_PERF.writeDataPoint = () => { throw Error('unavailable'); };
  assert.equal((await worker.fetch(req(product), env)).status, 403);
});
test('optional bursts are bounded independently and never prevent saving',async()=>{
  let now=Date.now();
  const events=[];
  const worker=wrapSite({fetch:async()=>new Response(null,{status:204})},()=>now);
  const submit=path=>worker.fetch(req(path,'POST',write),{CC_PERF:{writeDataPoint:event=>events.push(event)}});
  for(let i=0;i<60;i++)assert.equal((await submit('/api/product-click')).status,204);
  const capped=await submit('/api/product-click?private=hidden');
  assert.equal(capped.status,429);
  assert.equal(capped.headers.get('retry-after'),'1');
  assert.equal((await submit('/api/ui-timing')).status,204);
  assert.equal((await submit(product)).status,204);
  assert.deepEqual(events.filter(e=>e.blobs[0]==='api-failure').map(e=>e.blobs),[['api-failure','product-click']]);
  assert.equal(events.filter(e=>e.blobs[1]==='accepted').length,60);
  assert.equal(events.at(-1).blobs[1],'edge_limit');
  assert.ok(!JSON.stringify(events).includes('hidden'));
  now+=1000;
  assert.equal((await submit('/api/product-click')).status,204);
});
test('a missing diagnostics backend cannot change an application failure',async()=>{
  const worker=wrapSite({fetch:async()=>{throw Error('internal');}});
  const response=await worker.fetch(req('/api/stores','POST',write),{CC_PERF:{writeDataPoint(){throw Error();}}});
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:'service_unavailable'});
});
test('Retired credits and private exports cannot be served as public assets',()=>{
  for(const path of ['/garment-credits.txt','/backup/','/backups/test','/old/example.sql.gz','/example.BAK','/archive/example.dump']){
    for(const method of ['GET','HEAD']){
      const result=guardRequest(req(path,method));
      assert.equal(result.status,404);
      assert.equal(result.body,null);
    }
  }
  for(const path of ['/ar/stores','/ar/stores/backup','/cairo-clothes-hanger.png','/cc-interface-17.css']){
    assert.equal(guardRequest(req(path)),null);
  }
});
test('Only documented same-origin browser writes reach APIs',()=>{
  for(const method of ['POST','PATCH','DELETE','PUT']){
    assert.equal(guardRequest(req(product,method,write)),null);
    for(const headers of [{},{...write,origin:'null'},{...write,origin:'https://other.invalid'},{...write,'sec-fetch-site':'cross-site'}]){
      assert.equal(guardRequest(req(product,method,headers)).status,403);
    }
  }
  for(const method of ['GET','HEAD','OPTIONS'])assert.equal(guardRequest(req(product,method)),null);
  const upload={...write,'content-type':'multipart/form-data; boundary=abc'};
  for(const method of ['POST','PATCH'])assert.equal(guardRequest(req(product,method,upload)),null);
  assert.equal(guardRequest(req('/api/account','POST',upload)).status,415);
  assert.equal(guardRequest(req(product,'DELETE',upload)).status,415);
});
test('Inactive integrations remain closed without blocking callbacks',()=>{
  for(const p of ['/api/ai','/api/agents/chat','/api/mcp','/ar/api/mcp','/en/api/mcp','/api/payments/webhook','/api/webhooks/payment','/api/checkout']){
    assert.equal(guardRequest(req(p,'POST',write)).status,404);
  }
  assert.equal(guardRequest(req('/auth/callback?code=example','GET',{'sec-fetch-site':'cross-site'})),null);
});
test('Private responses keep cookies and redirects and cannot be shared',async()=>{
  for(const path of [product,'/auth/callback','/en/auth/continue','/ar/account','/ar/admin','/ar/store-dashboard']){
    const response=new Response(null,{status:303,headers:[['Location','/'],['Set-Cookie','a=1; HttpOnly'],['Set-Cookie','b=; Max-Age=0'],['CDN-Cache-Control','public']]});
    const given=await guardResponse(req(path),response);
    assert.equal(given.status,303);
    assert.equal(given.headers.get('Location'),'/');
    assert.equal(given.headers.get('Cache-Control'),'private, no-store');
    assert.equal(given.headers.get('CDN-Cache-Control'),null);
    assert.equal(given.headers.getSetCookie().length,2);
    if(path.includes('/auth/'))assert.equal(given.headers.get('Referrer-Policy'),'no-referrer');
  }
});
test('A normal page keeps its stream, original CSP and script policy',async()=>{
  const body=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('content'));c.close()}});
  const csp="object-src 'none'; script-src 'self' 'nonce-test'";
  const out=await guardResponse(req('/'),new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp}}));
  assert.equal(out.body,body);
  assert.equal(await out.text(),'content');
  assert.equal(out.headers.get('Content-Security-Policy'),csp+", script-src-attr 'none'");
  assert.equal(out.headers.get('X-Frame-Options'),'DENY');
});
test('Public cache behavior and validators survive',async()=>{
  const out=await guardResponse(req('/logo.png'),new Response(null,{status:304,headers:{ETag:'"file"','Cache-Control':'public, max-age=86400'}}));
  assert.equal(out.status,304);
  assert.equal(out.headers.get('Cache-Control'),'public, max-age=86400');
  assert.equal(out.headers.get('ETag'),'"file"');
});
test('Unexpected error details are discarded while API error codes are retained',async()=>{
  for(const [input,expected] of [['account_type_unavailable','account_type_unavailable'],['image_upload_failed','image_upload_failed'],['internal_message','service_unavailable'],['a'.repeat(6000),'service_unavailable']]){
    const r=Response.json({error:input,details:'debug'},{status:503,statusText:'debug',headers:{'Retry-After':'17'}});
    const out=await guardResponse(req(product),r);
    assert.deepEqual(await out.json(),{error:expected});
    assert.equal(out.statusText,'');
    assert.equal(out.headers.get('Retry-After'),'17');
  }
  const html=await guardResponse(req('/api/test'),new Response('<html>debug</html>',{status:500}));
  assert.deepEqual(await html.json(),{error:'service_unavailable'});
  const limit=await guardResponse(req(product),Response.json({error:'product_write_rate_limit',retry_after:17},{status:429}));
  assert.deepEqual(await limit.json(),{error:'product_write_rate_limit',retry_after:17});
});

// The guard hides codes it does not know. Without this check, a new code shows
// people the generic message instead of the step that finishes their request.
test('Every server error code written in the app reaches the page unchanged',async()=>{
  const codes=new Set();
  for(const file of globSync(['app/**/*.ts','lib/**/*.ts'],{cwd:new URL('..',import.meta.url)})){
    const source=readFileSync(new URL('../'+file.replaceAll('\\','/'),import.meta.url),'utf8');
    for(const [,code] of source.matchAll(/error:\s*'([a-z_]+)'\s*\},\s*(?:\{\s*status:\s*)?5\d\d/g))codes.add(code);
  }
  for(const code of ['cleanup_interrupted','permanent_delete_retry','shopper_update_failed'])assert.ok(codes.has(code),code);
  for(const code of codes){
    const out=await guardResponse(req('/api/account/delete'),Response.json({error:code},{status:503}));
    assert.deepEqual(await out.json(),{error:code});
  }
});

test('Site exceptions stay private and rejected writes do not reach the application', async()=>{
  let visits=0;
  const app=wrapSite({fetch(){visits++;throw Error('internal test message')}});
  assert.equal((await app.fetch(req('/api/merchant/products','POST'))).status,403);
  assert.equal(visits,0);
  const api=await app.fetch(req('/api/merchant/products'));
  assert.equal(api.status,503);
  assert.deepEqual(await api.json(),{error:'service_unavailable'});
  for (const url of ['/ar','/en']) {
    const page=await app.fetch(req(url));
    assert.equal(page.status,503);
    assert.doesNotMatch(await page.text(),/internal test message/);
    assert.equal(page.headers.get('Cache-Control'),'private, no-store');
  }
  assert.equal(visits,3);
});
