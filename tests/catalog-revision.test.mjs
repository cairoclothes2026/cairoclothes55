import assert from 'node:assert/strict';
import test from 'node:test';
import { readVersionedCatalog, revisionCircuit } from '../lib/catalog-cache.ts';

const origin = 'https://shop.example';
const first = 'a'.repeat(32);
const second = 'b'.repeat(32);
const catalog = { source: 'database', products: [{ id: 'shirt', price: 820 }], stores: [], areas: [] };

test('revision failures pause only the optional cache probe, then permit one recovery trial', async () => {
  let now = 123, calls = 0;
  const probe = revisionCircuit(() => now);
  const fail = async () => { calls++; throw Error('offline'); };
  for (let i=0;i<5;i++) assert.equal(await probe(fail),null);
  assert.equal(calls,3);
  const s = fixture();
  await s.request();
  s.data = { ...catalog, products: [{ id:'shirt',price:870,available:false }] };
  s.revision = () => probe(fail);
  assert.deepEqual(await s.request(),s.data);
  assert.equal(calls,3);
  now += 15000;
  const trial = probe(async () => second);
  assert.equal(await probe(fail),null);
  assert.equal(await trial,second);
  assert.equal(await probe(async () => first),first);
});

function fixture() {
  const entries = new Map();
  const state = {
    reads: 0, revisions: 0, writes: 0, entries,
    current: first, data: catalog, healthy: true,
    async revision() { state.revisions++; return state.current; },
    async read() { state.reads++; return state.data; },
    async put(key, response) { state.writes++; entries.set(key, response); },
    async match(key) { return entries.get(key)?.clone(); },
    async open(name) { state.namespace = name; return state; },
    async request(scope = 'catalog:discovery') {
      const jobs = [];
      const result = await readVersionedCatalog(scope, state.revision, state.read,
        () => state.healthy, state, origin, job => jobs.push(job));
      await Promise.all(jobs);
      return result;
    },
  };
  return state;
}

test('every hit needs the live revision and a matching scope; stale entries become unreachable', async () => {
  const s = fixture();
  assert.deepEqual(await s.request(), catalog);
  assert.equal(s.namespace, 'cc-anonymous-catalog-v1');
  const hit = s.entries.get(origin + '/_edge/catalog/' + first + '/catalog%3Adiscovery');
  assert.equal(hit.headers.get('cache-control'), 'public, max-age=900');
  assert.equal(hit.headers.get('x-cc-revision'), first);
  assert.deepEqual(await s.request(), catalog);
  assert.equal(s.reads, 1);
  assert.equal(s.revisions, 3);
  await s.request('catalog:all');
  assert.equal(s.reads, 2);
  s.current = second;
  s.data = { ...catalog, products: [{ id: 'shirt', price: 830 }] };
  assert.deepEqual(await s.request(), s.data);
  assert.equal(s.reads, 3);
  assert.equal(s.entries.size, 3);
});

test('missing, invalid or failed revision reads bypass a previous hit without overwriting it', async () => {
  const s = fixture();
  await s.request();
  s.data = { ...catalog, products: [] };
  for (const invalid of [null, '', first.slice(1), first + '/', 'g'.repeat(32)]) {
    s.current = invalid;
    assert.deepEqual(await s.request(), s.data);
  }
  s.revision = async () => { throw Error('unavailable'); };
  assert.deepEqual(await s.request(), s.data);
  assert.equal(s.writes, 1);
  s.read = async () => { throw Error('database offline'); };
  await assert.rejects(s.request(), /database offline/);
});

test('invalid responses and mismatched revision headers never override the live catalog', async () => {
  const stale = { ...catalog, products: [] };
  const headers = { 'X-CC-Revision': first };
  for (const response of [
    Response.json(stale, { headers: { 'X-CC-Revision': second } }),
    Response.json(stale, { status: 503, headers }),
    Response.json({ ...stale, source: 'demo' }, { headers }),
    Response.json({ ...stale, stores: null }, { headers }),
    new Response('broken', { headers }),
  ]) {
    const s = fixture();
    s.match = async () => response;
    assert.deepEqual(await s.request(), catalog);
    assert.equal(s.reads, 1);
  }
});

test('a concurrent edit or a failed second revision check prevents a stale cache fill', async () => {
  for (const changed of [second, null]) {
    const s = fixture();
    s.read = async () => { s.current = changed; return catalog; };
    assert.deepEqual(await s.request(), catalog);
    assert.equal(s.revisions, 2);
    assert.equal(s.writes, 0);
  }
});

test('simultaneous misses share a healthy public snapshot only for the exact same revision and filter',async()=>{
  const s=fixture();
  const [a,b]=await Promise.all([s.request(),s.request(),s.request('catalog:all')]);
  assert.equal(s.reads,2);
  assert.deepEqual(a,b);
  assert.notEqual(a.products,b.products);
  const failed=fixture();
  failed.healthy=false;
  await Promise.all([failed.request(),failed.request()]);
  assert.equal(failed.reads,2);
  assert.equal(failed.writes,0);
  const broken=fixture();
  let n=0;
  broken.read=async()=>{ if(++n===1)throw Error('retry'); return catalog; };
  const results=await Promise.allSettled([broken.request(),broken.request()]);
  assert.deepEqual(results.map(r=>r.status),['rejected','fulfilled']);
});

test('a delayed cache write shares data only until publication, under the same revision', async () => {
  const s = fixture();
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const put = s.put;
  s.put = async (key, response) => {
    started.resolve();
    await gate.promise;
    return put(key, response);
  };
  const initial = s.request();
  await started.promise;
  try {
    const wave = await Promise.all(Array.from({length:50}, () => s.request()));
    assert.equal(s.reads, 1);
    assert.deepEqual(wave[0], catalog);
    assert.notEqual(wave[0].products, wave[1].products);
    s.current = second;
    s.data = {...catalog,products:[{id:'shirt',price:860}]};
    const jobs = [];
    const updated = await readVersionedCatalog('catalog:discovery',s.revision,s.read,
      () => true,s,origin,job => jobs.push(job));
    assert.deepEqual(updated, s.data);
    assert.equal(s.reads, 2);
    gate.resolve();
    await Promise.all(jobs);
  } finally { gate.resolve(); await initial; }
  s.entries.clear();
  await s.request();
  assert.equal(s.reads, 3);
});

test('a rejected background write or scheduler leaves no reusable snapshot', async () => {
  const s = fixture();
  s.put = async () => { throw Error('cache offline'); };
  await s.request();
  await s.request();
  await readVersionedCatalog('catalog:discovery', s.revision,s.read,
    () => true,s,origin,() => { throw Error('closed'); });
  await s.request();
  assert.equal(s.reads, 4);
});

test('cache outages do not fail database reads', async () => {
  for (const operation of ['open', 'match', 'put']) {
    const s = fixture();
    s[operation] = async () => { throw Error('cache unavailable'); };
    assert.deepEqual(await s.request(), catalog);
    assert.equal(s.reads, 1);
    assert.equal(s.entries.size, 0);
  }
});

test('partial, demo, oversized and arbitrary empty lookup results stay out of the cache', async () => {
  const s = fixture();
  s.healthy = false;
  await s.request();
  s.healthy = true;
  for (const data of [
    { ...catalog, source: 'demo' },
    { ...catalog, stores: Array(501).fill({}) },
    { ...catalog, products: [{ ar: 'ق'.repeat(262144) }] },
  ]) {
    s.data = data;
    await s.request();
  }
  s.data = { ...catalog, products: [] };
  for (const scope of ['product:missing', 'store:missing', 'category:unknown']) await s.request(scope);
  assert.equal(s.writes, 0);
  await s.request('category:kids');
  await s.request('catalog:discovery');
  assert.equal(s.writes, 2);
});

test('100 waiters share slow data fills in each independent runtime, and reads stay bounded on probe outage', async () => {
  await Promise.all([200, 450, 1000].map(async ms => {
    const f = fixture();
    f.read = async () => { f.reads++; await new Promise(resolve => setTimeout(resolve, ms)); return catalog; };
    await Promise.all(Array.from({length:100}, () => f.request()));
    assert.equal(f.reads, 1);
  }));
  const f = fixture();
  f.revision = async () => null;
  f.read = async () => { f.reads++; await new Promise(resolve => setTimeout(resolve, 10)); return catalog; };
  const wave = await Promise.allSettled(Array.from({length:100}, () => f.request()));
  assert.equal(f.reads, 4);
  assert.equal(wave.filter(row => row.reason?.retryAfter === 2).length, 96);
});
