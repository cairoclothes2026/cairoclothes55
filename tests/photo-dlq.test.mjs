import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import worker from '../ops/silk-19/consumer.js';

const config = name => JSON.parse(readFileSync(new URL('../ops/silk-19/' + name, import.meta.url), 'utf8'));
const source = config('queue.json');
const candidate = config('photo-dlq.example.json');
const id = '11111111-2222-3333-4444-555555555555';

test('DLQ template preserves the archived consumer settings without activating a queue', () => {
  const { dead_letter_queue, ...rest } = candidate;
  assert.deepEqual(rest, source.consumer);
  assert.equal(dead_letter_queue, 'cairo-clothes-photos-dlq-v1');
  assert.notEqual(dead_letter_queue, source.queue_name);
});

test('only a terminal failure logs a validated product ID and leaves delivery to the queue', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const points = [], retries = [];
  let acked = 0;
  const env = {
    CC_PERF: { writeDataPoint(p) { points.push(p); } },
    STOREFRONT: { async fetch() { throw new Error('not for logs'); } }
  };
  const last = candidate.settings.max_retries + 1;
  const deliver = (attempts, productId = id) => worker.queue({ messages: [{
    attempts, body: { id: productId, extra: 'not for logs' },
    ack() { acked++; }, retry(options) { retries.push(options.delaySeconds); }
  }] }, env);
  for (let n = 1; n < last; n++) await deliver(n);
  assert.equal(log.mock.callCount(), 0);
  await deliver(last);
  assert.deepEqual(retries, [15, 30, 60, 120]);
  assert.equal(acked, 0);
  assert.equal(points.at(-1).blobs[1], 'failed');
  await deliver(last, 'invalid');
  env.STOREFRONT.fetch = async () => new Response(null, { status: 404 });
  await deliver(last);
  assert.equal(acked, 2);
  assert.deepEqual(log.mock.calls.map(c => c.arguments), [[{
    event: 'photo_job_exhausted', productId: id, attempt: last
  }]]);
  assert.ok(!JSON.stringify(points).includes(id));
});

test('private release probe uses current assets and a validated, published grid path', async () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const header = read('components/AnimatedWordmark.tsx') + read('components/StorefrontStyles.tsx');
  const grid = '/images/cc-grid-' + id + '.webp';
  const home = ['app/(default)/layout.tsx','components/HomePage.tsx','components/home/HomeSections.tsx'].map(read).join() + header;
  const stores = read('app/[locale]/layout.tsx') + read('components/StoreDirectory.tsx') + header;
  const points = [], urls = [];
  let acked = 0;
  const env = {
    CC_PERF: {writeDataPoint(point) { points.push(point.blobs); }},
    STOREFRONT: {async fetch(request) {
      const {origin,pathname,search} = new URL(request.url);
      assert.equal(origin, 'https://cairoclothes.com');
      assert.equal(request.redirect, 'manual');
      urls.push(pathname + search);
      if (pathname === '/') return new Response(home + ' ' + grid);
      if (pathname === '/ar/stores') return new Response(stores);
      const bytes = readFileSync(new URL('../public' + (pathname === grid ? '/cc-floor-17.webp' : pathname), import.meta.url));
      return new Response(bytes, {headers: {'content-type':pathname.endsWith('.webp')?'image/webp':pathname.endsWith('.webm')?'video/webm':'text/plain'}});
    }}
  };
  await worker.queue({ messages:[{
    body:{kind:'check-release',path:'/must-never-fetch'}, ack(){acked++;}
  }] }, env);
  assert.equal(acked, 1);
  assert.equal(points.length, 15);
  assert.deepEqual(points.filter(([,status]) => status !== 'ok'), []);
  assert.deepEqual(urls.slice(-2), [grid,grid]);
  assert.ok(!urls.includes('/must-never-fetch'));
  assert.ok(!JSON.stringify(points).includes(id));
});

test('recheck walks only gallery metadata and retries missing objects, not unpublished listings',async()=>{
  const events=[], urls=[];
  let missing=true;
  const env={STOREFRONT:{fetch(req){
    urls.push([req.method,req.url]);
    if(req.method==='GET')return new Response('photo',{headers:{'content-type':'image/jpeg','x-cc-photo-count':'3'}});
    return new Response(null,{status:404,headers:missing?{'x-cc-photo-state':'missing'}:{}});
  }}};
  const run=gallery=>worker.queue({messages:[{body:{id,gallery},attempts:1,
    ack(){events.push('ack');},retry(){events.push('retry');}}]},env);
  await run(false);await run(true);missing=false;await run(true);
  assert.deepEqual(events,['ack','retry','ack']);
  assert.deepEqual(urls.map(([method])=>method),['GET','GET','HEAD','GET','HEAD']);
  assert.equal(urls[2][1],'https://cairoclothes.com/media/products/'+id+'?slot=1');
});
