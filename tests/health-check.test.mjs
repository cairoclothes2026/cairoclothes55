import test from 'node:test';
import assert from 'node:assert/strict';
import {runChecks,checkDocument,percentiles} from '../lib/health-check.ts';

test('monitor validates content even if an error page reports success',()=>{
  assert.equal(checkDocument('home','<html><main id="discover">'),'ok');
  assert.equal(checkDocument('stores','<html>دليل المحلات'),'ok');
  assert.equal(checkDocument('sitemap','<sitemapindex><sitemap><loc>https://cairoclothes.com/sitemap/pages.xml</loc></sitemap></sitemapindex>'),'ok');
  for (const id of ['home','sitemap','stores']) assert.throws(()=>checkDocument(id,'<html>Internal Server Error</html>'));
});
test('slow reads, no data and failures have distinct states and redact diagnostics',async()=>{
  let ms=0;
  const results=await runChecks([
    {id:'catalog',run:async()=> 'empty'},
    {id:'stores',run:async()=>{throw new Error('private database text');}},
    {id:'home',run:async()=>{ms=4000;return 'ok';}},
  ],new AbortController().signal,()=>ms);
  assert.deepEqual(results.map(x=>x.state),['empty','failed','slow']);
  assert.ok(!JSON.stringify(results).includes('private'));
  assert.equal((await runChecks([{id:'home',run:async()=> 'ok'}],AbortSignal.abort()))[0].state,'failed');
});
test('percentile reporting waits for adequate sample counts',()=>{
  const input=Array.from({length:100},(_,i)=>100-i);
  assert.deepEqual(percentiles([...input,NaN,-1]),{count:100,median:50,p95:95,p99:99});
  assert.equal(percentiles(input.slice(0,19)).p95,null);
  assert.equal(percentiles(input.slice(0,99)).p99,null);
});
