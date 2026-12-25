import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyHero17} from './archive/adapt-hero.mjs';

const text=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const frame='/images/cc-walk-frame-17-2.webp';
const bytes=readFileSync(new URL('../../public'+frame,import.meta.url));
assert.ok(text('./build-assets.mjs').includes(frame.slice(1)));
const release=text('./cc-release.js');
const run=Function('app','artwork',release.slice(release.indexOf('function staticArt')).replace('export default {','return {'));
const site=run({fetch(){throw Error('Retired image leaked to the old asset store')}},{[frame]:bytes.toString('base64')});
for(const path of [frame,'/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp']){
  for(const method of ['GET','HEAD']){
    const r=await site.fetch(new Request('https://cairoclothes.com'+path+'?reload=1',{method}),{},{});
    assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'image/webp');
    const body=Buffer.from(await r.arrayBuffer());
    if(method==='HEAD')assert.equal(body.length,0);
    else assert.ok(bytes.equals(body));
  }
}
assert.throws(()=>applyHero17(new Map(),{}),/Unexpected v17.2 bundle/);
console.log('Hero frame and both retired paths passed GET and HEAD.');
