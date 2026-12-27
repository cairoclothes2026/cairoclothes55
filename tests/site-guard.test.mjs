import test from 'node:test';
import assert from 'node:assert/strict';
import { guardRequest, guardResponse, wrapSite } from '../ops/silk-19/guard.js';
const site='https://shop.invalid';
const req=(path,method='GET',headers={})=>new Request(site+path,{method,headers});
const write={origin:site,'content-type':'application/json'};
const product='/api/merchant/products';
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
  for(const p of ['/api/ai','/api/agents/chat','/api/payments/webhook','/api/webhooks/payment','/api/checkout']){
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

test('edge bursts throttle only the same operation and network, after origin checks',async t=>{
  t.mock.timers.enable({apis:['Date'],now:500000});
  const worker=wrapSite({fetch(){return new Response(null,{status:204})}});
  const send=(p='/api/stores',ip='192.0.2.5',method='POST',extra={}) =>
    worker.fetch(req(p,method,{...write,'cf-connecting-ip':ip,...extra}));
  const batch=await Promise.all(Array.from({length:33},()=>send()));
  assert.equal(batch.filter(r=>r.status===204).length,30);
  const rejected=batch.filter(r=>r.status===429);
  assert.equal(rejected.length,3);
  assert.equal(rejected[0].headers.get('retry-after'),'60');
  assert.equal(rejected[0].headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await rejected[0].json(),{error:'rate_limited',retry_after:60});
  assert.equal((await send('/api/stores/?page=2')).status,429);
  assert.equal((await send('/api/stores','192.0.2.5','POST',{origin:'null'})).status,403);
  assert.equal((await send('/api/stores','192.0.2.6')).status,204);
  assert.equal((await send('/api/stores','192.0.2.5','GET')).status,204);
  assert.equal((await send('/api/merchant/store-address')).status,204);
  t.mock.timers.tick(60000);
  assert.equal((await send()).status,204);
});

test('catalog and upload bursts have independent caps, without limiting normal page reads',async()=>{
  const worker=wrapSite({fetch(){return new Response(null,{status:204})}});
  const call=(path,method='POST')=>worker.fetch(req(path,method,{...write,'cf-connecting-ip':'192.0.2.9'}));
  for(const [path,count] of [['/api/catalog/page',180],['/api/merchant/products',90]]){
    for(let i=0;i<count;i++)assert.equal((await call(path)).status,204);
    assert.equal((await call(path)).status,429);
    assert.equal((await call('/ar/men','GET')).status,204);
  }
});
