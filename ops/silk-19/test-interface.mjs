import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addInterface} from './archive/adapt-interface.mjs';

const css='/cc-interface-12.css',entry='/cc-interface-12.mjs';
const files=[css,entry,'/cc-auth-12.mjs','/cc-nav-12.mjs','/cc-price-12.mjs'];
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const assets=Object.fromEntries(files.map(file=>[file,read('../../public'+file)]));
// The historical adapter required a self-contained pricing module larger than
// 500 bytes. Current cached URLs re-export the live implementation instead.
const legacy = await import('../../public/cc-price-12.mjs');
const current = await import('../../public/cc-price-19.mjs');
assert.equal(legacy.priceProposal,current.priceProposal);
assert.equal(legacy.initPrice,current.initPrice);
assets['/cc-price-12.mjs']=read('../../public/cc-price-19.mjs');
const root='_next/static/worker-entry-_JldUzuT.js',localized='_next/static/layout-CP-Swm2_.js';
const original=r=>'(0,'+r+'.jsx)(`link`,{rel:`stylesheet`,href:`/cc-silk-19a.css?v=4`})';
const fixture=new Map([[root,original('Z')],[localized,original('p')],['cc-release.js',''],['metrics.js',''],
  ['_next/static/HomePage-ziaapbkl.js','/cc-walk-1.mjs?v=7'],
  ['silk-assets.js','export default '+JSON.stringify({'/cc-walk-1.mjs':'streetCamera(phase)',a:1,b:2,c:3,d:4})+';\n']]);
while(fixture.size<226)fixture.set('module'+fixture.size,'unchanged');
const result=addInterface(new Map(fixture),assets);
for(const layout of [root,localized]){
  const script=result.get(layout);
  assert.ok(script.includes(entry)&&script.includes(css)&&script.startsWith(fixture.get(layout)));
}
for(const name of files.slice(2))assert.ok(assets[entry].includes(name));
assert.throws(()=>addInterface(new Map(result),assets));
assert.throws(()=>addInterface(new Map(fixture),{}));
assert.throws(()=>addInterface(new Map(),assets));
const inline=JSON.parse(result.get('silk-assets.js').slice(15,-2));
for (const file of files) assert.equal(inline[file],assets[file]);
assert.equal(inline['/cc-walk-1.mjs'],'streetCamera(phase)');
console.log('Passed both layout insertions, asset consistency, rollback guards and retained hero.');
