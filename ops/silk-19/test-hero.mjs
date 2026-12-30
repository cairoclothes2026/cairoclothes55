import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {applyHero17} from './archive/adapt-hero.mjs';

const text=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const frame='/images/cc-walk-frame-25.webp',film='/cc-walk-25.webm';
const retired=['/images/cc-walk-frame-17-3.webp','/images/cc-walk-frame-17-2.webp','/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp','/images/cc-walk-frame-21.webp','/images/cc-walk-frame-22.webp','/images/cc-walk-frame-24.webp'];
const [bytes,walk]=[frame,film].map(path=>readFileSync(new URL('../../public'+path,import.meta.url)));
for(const path of [frame,film])assert.ok(text('./build-assets.mjs').includes(path.slice(1)));
assert.ok(!existsSync(new URL('../../public'+retired[1],import.meta.url)));
assert.ok(text('./consumer.js').includes(frame));
for(const path of retired) {
  assert.ok(!text('./build-assets.mjs').includes(path.slice(1)));
  assert.ok(!text('./consumer.js').includes(path));
}
for(const url of ['/cc-hero-25.mjs',film])assert.ok(text('./consumer.js').includes(url));
const release=text('./cc-release.js');
const run=Function('app','artwork',release.slice(release.indexOf('function staticArt')).replace('export default storefront;','return storefront;'));
const site=run({fetch(){throw Error('Retired image leaked to the old asset store')}},{[frame]:bytes.toString('base64'),[film]:walk.toString('base64')});
for(const path of [frame,...retired]){
  for(const method of ['GET','HEAD']){
    const r=await site.fetch(new Request('https://cairoclothes.com'+path+'?reload=1',{method}),{},{});
    assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'image/webp');
    assert.match(r.headers.get('cache-control'),path===frame?/immutable/:/no-cache/);
    const body=Buffer.from(await r.arrayBuffer());
    if(method==='HEAD')assert.equal(body.length,0);
    else assert.ok(bytes.equals(body));
  }
}
const played=await site.fetch(new Request('https://cairoclothes.com'+film),{},{});
assert.equal(played.headers.get('content-type'),'video/webm');
assert.match(played.headers.get('cache-control'),/immutable/);
assert.ok(walk.equals(Buffer.from(await played.arrayBuffer())));
assert.equal(played.headers.get('accept-ranges'),'bytes');
const size=walk.length,part=async(range,extra={},method='GET')=>{
  const r=await site.fetch(new Request('https://cairoclothes.com'+film,{method,headers:{range,...extra}}),{},{});
  return [r.status,r.headers.get('content-range'),Buffer.from(await r.arrayBuffer())];
};
for(const [range,from,to] of [['bytes=0-1',0,1],['bytes=1-1',1,1],['bytes=100-355',100,355],['bytes=5-',5,size-1],['bytes=-7',size-7,size-1],
  [`bytes=${size-2}-${size+9}`,size-2,size-1],['bytes=-'+(size+9),0,size-1]]){
  const [status,sent,body]=await part(range);
  assert.deepEqual([status,sent],[206,`bytes ${from}-${to}/${size}`],range);
  assert.ok(walk.subarray(from,to+1).equals(body),range);
}
for(const range of [`bytes=${size}-`,'bytes=-0'])assert.deepEqual((await part(range)).slice(0,2),[416,`bytes */${size}`],range);
for(const range of ['bytes=9-3','bytes=0-1,5-6','bytes=-','items=0-1'])assert.deepEqual([(await part(range))[0],(await part(range))[2].length],[200,size],range);
assert.equal((await part('bytes=0-1',{'if-range':'"old"'}))[0],200);
assert.deepEqual((await part('bytes=0-1',{},'HEAD')).slice(0,2),[200,null]);
assert.throws(()=>applyHero17(new Map(),{}),/Unexpected v17.2 bundle/);
console.log('Hero film, its parts, frame and all retired paths passed GET and HEAD.');
