import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { authFailure, createEmailCodeGuard } from '../lib/auth-feedback.ts';
import consumer from '../ops/silk-19/consumer.js';
import { wrapSite } from '../ops/silk-19/guard.js';
import { sendNotice } from '../ops/silk-19/metrics.js';
import { photoAlerts, retryPhoto } from '../ops/silk-19/photo-alerts.js';
import { publicBucket } from '../ops/silk-19/public-route.js';
import { uiTiming } from '../ops/silk-19/public-telemetry.js';

const origin = 'https://site.invalid';
const id = '01000000-0000-4000-8000-000000000001';
const failedAt = '2026-06-01T12:30:00Z';
const latest = at => ({ name: 'z:latest:' + (9999999999999-at), metadata: {at} });
const metrics = events => ({CC_PERF: {writeDataPoint: event => events.push(event)}});

test('pagination finds the 101st record, limits each scan and resolves the newest application independently', async () => {
  const now = Date.now();
  const calls = [];
  const env = {PHOTO_ALERTS:{list: async opts => {
    calls.push(opts);
    if (opts.prefix) return {keys: [latest(now)]};
    if (!opts.cursor) return {keys: Array(100).fill({name:'z:retry:'+id}), list_complete:false, cursor:'b'};
    if (opts.cursor==='b') return {keys:[{name:id,metadata:{failedAt}}], list_complete:false, cursor:'c'};
    if (opts.cursor==='c') return {keys:[latest(now-1000)], list_complete:false, cursor:'d='};
    assert.equal(opts.cursor, 'd=');
    return {keys:[{name:'cleanup:'+id,metadata:{failedAt}}], list_complete:true};
  }}};
  const get = (suffix='',allowed=true) => photoAlerts(Response.json({}),env,allowed,origin+suffix);
  assert.equal((await get('?cursor=%23')).status,400);
  await get('',false);
  assert.equal(calls.length,0);
  const first = await (await get()).json();
  assert.deepEqual(first, {alerts:[{productId:id,failedAt}],lastApplication:now,complete:false,nextCursor:'d='});
  assert.deepEqual(calls.map(c=>c.limit),[100,100,100,1]);
  const second = await (await get('?cursor=d%3D')).json();
  assert.deepEqual(second, {alerts:[{productId:id,failedAt,cleanup:true}],lastApplication:now,complete:true});
});

test('failed submission can be retried immediately, a concurrent submission waits and success starts cooldown', async () => {
  let sends=0, cooldown=0;
  const env={PHOTO_ALERTS:{
    getWithMetadata: async () => ({metadata:{failedAt}}), get:async()=>cooldown,
    put:async (key,value,opts) => {cooldown=opts.expirationTtl;},
  }, PHOTO_JOBS:{send:async()=>{await setImmediate(); if(++sends===1)throw Error('offline');}}};
  const recheck = () => retryPhoto(Response.json({productId:id,failedAt}),env);
  const first = recheck();
  assert.equal((await recheck()).status,429);
  assert.equal((await first).status,503);
  assert.equal(cooldown,0);
  assert.equal((await recheck()).status,202);
  assert.equal(cooldown,300);
  assert.equal((await recheck()).status,429);
  assert.equal(sends,2);
});

test('a mixed batch prioritizes applications and retries only the temporarily unavailable photo', async () => {
  const events=[], actions=[], keys=[];
  const now=Date.now();
  let reads=0;
  const env={...metrics(events), PHOTO_ALERTS:{put:async key=>keys.push(key)},
    STOREFRONT:{fetch:async()=>++reads===1?new Response(null,{status:503}):new Response('valid',{headers:{'content-type':'image/webp'}})}};
  const msg=(name,body,attempts=1)=>({body,attempts,timestamp:new Date(now-3200),
    ack(){actions.push(name);},retry(opts){actions.push(opts.delaySeconds);}});
  const notice=at=>msg('notice',{kind:'store-application',id,at});
  await consumer.queue({messages:[msg('photo',{id}),notice(now),notice(now-500)]},env);
  await consumer.queue({messages:[msg('photo',{id},2)]},env);
  assert.deepEqual(actions,['notice','notice',15,'photo']);
  assert.equal(keys.sort()[0],latest(now).name);
  const ages=events.filter(e=>e.indexes[0]==='queue-age');
  assert.deepEqual(ages.map(e=>e.doubles[1]),[1,1,1,2]);
  assert.ok(ages.every(e=>e.doubles[0]>=3200));
  assert.equal(JSON.stringify(events).includes(id),false);
});

test('public timings accept fixed groups and ordered durations only',async()=>{
  for(const locale of ['ar','en'])for(const group of ['men','women','kids','locations','products','stores']) {
    assert.equal(publicBucket('/'+locale+'/'+group+'/slug'),group);
  }
  for(const path of ['/ar/account','/en/admin','/api/products','/ar/store-dashboard'])assert.equal(publicBucket(path),null);
  const events=[];
  const post=(page,first,end)=>uiTiming(new Request(origin+'/api/ui-timing',{method:'POST',headers:{
    origin,'X-CC-Screen':'mobile','X-CC-Metric':'LCP','X-CC-Time':'1600','X-CC-Page':page,'X-CC-First':first,'X-CC-End':end,
  }}),metrics(events));
  assert.equal((await post('products',300,475)).status,204);
  assert.equal((await post('/ar/products/private',300,475)).status,400);
  assert.equal((await post('products',500,475)).status,400);
  assert.deepEqual(events,[{indexes:['LCP'],blobs:['LCP','mobile','products'],doubles:[1600,300,475]}]);
});

test('CLS is sent in thousandths and stored as a layout score without identifiers',async()=>{
  const events=[];
  const post=value=>uiTiming(new Request(origin+'/api/ui-timing',{method:'POST',headers:{
    origin,'X-CC-Screen':'wide','X-CC-Metric':'CLS','X-CC-Time':value,'X-CC-Page':'products',
  }}),metrics(events));
  assert.equal((await post('37')).status,204);
  assert.equal((await post('0.037')).status,400);
  assert.equal((await post('NaN')).status,400);
  assert.deepEqual(events,[{indexes:['CLS'],blobs:['CLS','wide','products'],doubles:[0.037,0,0]}]);
});

test('click diagnostics separate database throttling from rejection without recording the URL',async()=>{
  const events=[];
  for(const status of [429,400,503]){
    const worker=wrapSite({fetch:async()=>new Response(null,{status})});
    await worker.fetch(new Request(origin+'/api/product-click?id='+id,{method:'POST',headers:{origin,'content-type':'application/json'}}),metrics(events));
  }
  assert.deepEqual(events.filter(e=>e.indexes[0]==='click').map(e=>e.blobs[1]),['database_limit','rejected','unavailable']);
  assert.equal(JSON.stringify(events).includes(id),false);
});

test('a delayed OTP provider prevents overlapping sends and safely recovers after failure',async()=>{
  const guard=createEmailCodeGuard();
  const send=async failure=>{
    const state=guard.begin('send');
    if(state!=='ready')return state;
    await setImmediate();
    guard.finish(!failure);
    return failure?authFailure('en',failure,'failed'):'sent';
  };
  const delayed=send({status:503,message:'private'});
  assert.equal(await send(),'busy');
  assert.match(await delayed,/could not reach/);
  assert.match(await send({status:429}),/Too many/);
  assert.equal(await send(),'sent');
  assert.equal(await send(),'wait');
  assert.equal(guard.begin('verify'),'ready');
  guard.finish();
});

test('a mock mail provider throttles without retry and recovers with a stable key after one transient failure',async t=>{
  const replies=[429,503,200], keys=[];
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    keys.push(opts.headers['Idempotency-Key']);
    await setImmediate();
    return new Response(null,{status:replies.shift()});
  });
  const send=()=>sendNotice({CC_NOTIFICATIONS:'enabled',RESEND_API_KEY:'mock'},'pending',id,'1','demo@example.invalid');
  assert.equal(await send(),'limited');
  assert.equal(keys.length,1);
  assert.equal(await send(),'accepted');
  assert.equal(keys.length,3);
  assert.equal(keys[1],keys[2]);
});
