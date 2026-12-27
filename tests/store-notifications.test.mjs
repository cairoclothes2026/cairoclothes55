import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { recordPhotoFailure, sendNotice } from '../ops/silk-19/metrics.js';

const id='01000000-0000-4000-8000-000000000001';
const owner='owner@example.invalid';
const env={CC_NOTIFICATIONS:'enabled',RESEND_API_KEY:'offline-fixture'};
const hooks=registerHooks({
  resolve(spec,ctx,next){
    if(spec==='next/server')return {url:'data:text/javascript,export const after=task=>globalThis.testNotices.push(task)',shortCircuit:true};
    return next(spec,ctx);
  },
});
const {notifyApplication,notifyDecision}=await import('../lib/store-notification.ts');
hooks.deregister();

test('mail is opt-in, verified test mode never delivers to a merchant, logs omit all addresses',async t=>{
  const calls=[],points=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push([url,options]);
    return new Response(null,{status:calls.length===1?503:200});
  });
  const testOnly={...env,CC_NOTIFICATIONS:'test',CC_PERF:{writeDataPoint:p=>points.push(p)}};
  for(const config of [{},{CC_NOTIFICATIONS:'enabled'},{RESEND_API_KEY:'offline-fixture'}])
    assert.equal(await sendNotice(config,'pending',id,'1',owner),'disabled');
  assert.equal(await sendNotice(testOnly,'active',id,'2',owner),'skipped');
  assert.equal(await sendNotice(env,'active',id,'2',owner+'\r\nBcc:a@b.c'),'skipped');
  assert.equal(calls.length,0);
  await recordPhotoFailure(testOnly,id);
  assert.equal(calls.length,2);
  assert.equal(calls[0][1].headers['Idempotency-Key'],calls[1][1].headers['Idempotency-Key']);
  assert.equal(calls[1][0],'https://api.resend.com/emails');
  assert.equal(calls[1][1].redirect,'error');
  assert.deepEqual(JSON.parse(calls[1][1].body).to,['cairoclothes2026@gmail.com']);
  assert.equal(calls[1][1].body.includes(id),false);
  assert.equal(points[0].blobs[1],'accepted');
  assert.doesNotMatch(JSON.stringify(points),/@|offline-fixture|01000000/);
});

test('a verified submission or an audited admin decision uses the owner only, with stable keys',async t=>{
  const previous=process.env;
  globalThis.testNotices=[];
  process.env={...previous,...env};
  t.after(()=>{process.env=previous;delete globalThis.testNotices;});
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(opts);
    return new Response(null,{status:200});
  });
  notifyApplication(id,{email:owner});
  notifyDecision({},null);
  assert.equal(globalThis.testNotices.length,0);
  notifyApplication(id,{email:owner,email_confirmed_at:'2026-01-01'});
  const db={rpc:async(name,args)=>{
    assert.equal(name,'cc_verified_notice_recipient');
    assert.equal(args.p_store_id,id);
    return {data:{email:owner,event_id:'35'}};
  }};
  for(const status of ['active','rejected','paused']){
    notifyDecision(db,{store_id:id,status,email:'supplied@example.invalid'});
  }
  for(const task of globalThis.testNotices)await task();
  assert.equal(calls.length,4);
  for(const c of calls)assert.deepEqual(JSON.parse(c.body).to,[owner]);
  assert.deepEqual(calls.map(c=>c.headers['Idempotency-Key']),['cc-pending-'+id+'-1',
    ...['active','rejected','paused'].map(s=>'cc-'+s+'-'+id+'-35')]);
  const warning=t.mock.method(console,'warn',()=>{});
  notifyDecision({rpc:async()=>({error:new Error(owner)})},{store_id:id,status:'active'});
  await globalThis.testNotices.at(-1)();
  assert.equal(calls.length,4);
  assert.deepEqual(warning.mock.calls[0].arguments,['store_notice','lookup_unavailable']);
});
