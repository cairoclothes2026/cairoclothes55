import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {applyHero17} from './archive/adapt-hero.mjs';

const text=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const frame='/images/cc-walk-frame-17-3.webp';
const retired=['/images/cc-walk-frame-17-2.webp','/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp'];
const bytes=readFileSync(new URL('../../public'+frame,import.meta.url));
assert.ok(text('./build-assets.mjs').includes(frame.slice(1)));
assert.ok(!existsSync(new URL('../../public'+retired[0],import.meta.url)));
assert.ok(text('./consumer.js').includes(frame));
for(const path of retired) {
  assert.ok(!text('./build-assets.mjs').includes(path.slice(1)));
  assert.ok(!text('./consumer.js').includes(path));
}
for(const url of ['/cc-hero-17.mjs?v=4','/cc-scene-17.mjs?v=4'])assert.ok(text('./consumer.js').includes(url));
const release=text('./cc-release.js');
const run=Function('app','artwork',release.slice(release.indexOf('function staticArt')).replace('export default {','return {'));
const site=run({fetch(){throw Error('Retired image leaked to the old asset store')}},{[frame]:bytes.toString('base64')});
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
assert.throws(()=>applyHero17(new Map(),{}),/Unexpected v17.2 bundle/);
console.log('Hero frame and all three retired paths passed GET and HEAD.');
