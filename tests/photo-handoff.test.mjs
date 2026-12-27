import assert from 'node:assert/strict';
import test from 'node:test';
import { enqueuePhoto, pendingPhoto, retryPhotos } from '../ops/silk-19/photo-handoff.js';
import { record } from '../ops/silk-19/metrics.js';

const id='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const pending=(product=id,age=0)=>'!photo:'+(Date.now()-age)+':'+product;

test('only recent, typed product generations can be replayed',()=>{
  assert.equal(pendingPhoto(pending()).productId,id);
  for(const name of [null,id,'z:application:'+id,pending('check-release'),pending()+':extra',
    pending(id,604801000),pending(id,-90000),'!photo:1:'+id])assert.equal(pendingPhoto(name),undefined);
});

test('stalled sends have a deadline and persist no customer attributes',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const writes=[],points=[];
  const task=enqueuePhoto({
    PHOTO_JOBS:{send:()=>new Promise(()=>{})},
    PHOTO_ALERTS:{put(...args){writes.push(args);}},
    CC_PERF:{writeDataPoint(point){points.push(point);}},
  },id);
  t.mock.timers.tick(750);
  await task;
  assert.equal(writes.length,1);
  assert.equal(pendingPhoto(writes[0][0]).productId,id);
  assert.deepEqual(points.map(p=>p.blobs[1]),['send_timeout','deferred']);
  assert(!JSON.stringify(points).includes(id));
});

test('repeated queue failure defers new sends, admits one probe, and recovers without a timer',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const log=t.mock.method(console,'error',()=>{});
  let sends=0, writes=0;
  const resume=Promise.withResolvers();
  const env={
    PHOTO_JOBS:{send(){ if(++sends<4)throw Error('private'); return resume.promise; }},
    PHOTO_ALERTS:{put(){writes++;}},
  };
  for(let i=0;i<4;i++){await enqueuePhoto(env,id); t.mock.timers.tick(1000);}
  assert.equal(sends,3);
  assert.equal(writes,4);
  assert.equal((await retryPhotos(env,new Headers())).status,429);
  t.mock.timers.tick(60000);
  const probe=enqueuePhoto(env,id);
  await enqueuePhoto(env,other);
  assert.equal(sends,4);
  assert.equal(writes,5);
  resume.resolve();
  await probe;
  await enqueuePhoto(env,id);
  assert.equal(sends,5);
  assert.equal(writes,5);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[[{event:'photo_queue_unavailable',retrySeconds:60}]]);
});

test('admin retry bounds and deduplicates records, skips terminal alerts, and keeps all unconfirmed work',async()=>{
  const queued=[],deleted=[];
  const names=[pending(id,8000),pending(id,5000),id,'z:application:'+id,pending(other),pending(other,500)];
  const env={
    PHOTO_ALERTS:{
      list(options){assert.deepEqual(options,{prefix:'!photo:',limit:5});return {keys:names.map(name=>({name}))};},
      delete(name){deleted.push(name);},
    },
    PHOTO_JOBS:{send(message){queued.push(message);if(message.id===other)throw Error('offline');}},
  };
  const output=await retryPhotos(env,new Headers());
  assert.deepEqual(await output.json(),{queued:1,incomplete:true});
  assert.deepEqual(queued,[{id},{id:other}]);
  assert.deepEqual(deleted,names.slice(0,2));
});

test('a cleanup failure reports uncertainty without sending again',async t=>{
  const log=t.mock.method(console,'error',()=>{});
  let sends=0;
  const env={
    PHOTO_ALERTS:{list:()=>({keys:[{name:pending()}]}), delete(){throw Error('private');}},
    PHOTO_JOBS:{send(){sends++;}},
  };
  const response=await retryPhotos(env,new Headers());
  assert.deepEqual(await response.json(),{queued:1,incomplete:true});
  assert.equal((await retryPhotos(env,new Headers())).status,429);
  assert.equal(sends,1);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[[{event:'photo_retry_cleanup_failed'}]]);
});

test('repeated server failures issue a bounded, anonymous operational alert, without suppressing metrics',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const log=t.mock.method(console,'error',()=>{});
  let count=0;
  const env={CC_PERF:{writeDataPoint(){count++;}}};
  for(let i=0;i<10;i++){
    record(env,'grid','unpublished',Date.now(),404);
    record(env,'client-supplied','error',Date.now(),500);
  }
  assert.equal(log.mock.callCount(),0);
  for(let i=0;i<20;i++)record(env,'grid','error',Date.now(),503);
  assert.equal(count,40);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[[{event:'repeated_service_failures',operation:'grid',errors:5,windowSeconds:60}]]);
  t.mock.timers.tick(301000);
  for(let i=0;i<5;i++)record(env,'grid','error',Date.now(),500);
  assert.equal(log.mock.callCount(),2);
});
