import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyToolbar,applyFilterPalette} from './archive/adapt-toolbar.mjs';
const root = new URL('../../',import.meta.url);
const read = name => readFileSync(new URL(name,root),'utf8').replaceAll('\r\n','\n');
const names = ["cc-header-16.css","cc-interface-16.css","cc-interface-16.mjs","cc-nav-16.mjs"];
const assets = Object.fromEntries(names.map(name=>['/'+name, read('public/'+name)]));
const entries = ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js'];
// Exercise the live SSR registration independently of the historical v16 adapter.
const styles = read('components/StorefrontStyles.tsx');
const sheets = ['/cc-header-17.css?v=2.1', '/cc-interface-17.css?v=6.1', '/cc-strip-17.css?v=4'];
assert.deepEqual([...styles.matchAll(/'(\/cc-[^']+\.css\?v=\d+(?:\.\d+)?)'/g)].map(match=>match[1]),sheets);
assert.match(styles,/preinit\(href,.*as: 'style'.*precedence: 'storefront'/);
const builds = read('ops/silk-19/build-assets.mjs');
for(const name of [...sheets,'/cc-interface-17.mjs','/cc-nav-17.mjs','/cc-hero-25.mjs']){
  const file = name.slice(1).split('?')[0];
  assert.ok(builds.includes('"'+file+'"') && read('public/'+file).length > 0,file);
}
for (const path of ['app/(default)/layout.tsx','app/[locale]/layout.tsx']){
  const layout=read(path);
  assert.equal(layout.split('<StorefrontStyles />').length,2);
  assert.equal(layout.split('src="/cc-interface-17.mjs?v=6.1"').length,2);
  assert.doesNotMatch(layout,/cc-(?:interface|header|nav)-16/);
}
assert.match(read('public/cc-interface-17.mjs'),/cc-nav-17\.mjs/);
assert.match(read('public/cc-nav-17.mjs'),/ccu-language/);
// Keep the archived migration's exact input rather than synthesizing it
// from production layouts whose registration API has since changed.
const layouts = entries.map(name=>name+'<link href="/cc-header-16.css"><link href="/cc-interface-16.css?v=2"><script src="/cc-interface-16.mjs"></script>');
const unversioned=layouts.map(html=>html.replace('cc-interface-16.css?v=2','cc-interface-16.css'));
const mods = new Map(Array.from({length:223},(_,i)=>[i,'fixture']));
mods.set('cc-protected.js','entry');
mods.set('guard.js','guard');
const art = Object.fromEntries(Array.from({length:23},(_,i)=>[i,'previous']));
art['/cc-hero-15.mjs']='keep hero';
mods.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
entries.forEach((name,i)=>mods.set(name,unversioned[i].replaceAll('-16.','-15.')));
assert.throws(()=>applyToolbar(new Map(mods),{}),/Unexpected assets/);
const mutated=new Map(mods);
mutated.set(entries[1],'changed');
assert.throws(()=>applyToolbar(mutated,assets),/Unexpected layout/);
assert.equal(mutated.get(entries[0]),mods.get(entries[0]));
applyToolbar(mods,assets);
entries.forEach((key,i)=>assert.equal(mods.get(key),layouts[i]));
assert.deepEqual(JSON.parse(mods.get('silk-assets.js').slice(15,-2)),{...art,...assets});
assert.throws(()=>applyToolbar(mods,assets),/Unexpected assets/);
const older=new Map(mods);
const oldArt=JSON.parse(older.get('silk-assets.js').slice(15,-2));
const key='/cc-interface-16.css';
oldArt[key]=assets[key].replace('@media (max-width: 600px) {\n    html body .cc-home .cc-mobile-search', '@media (hover: none), (any-pointer: coarse) {\n    html body .cc-home .cc-mobile-search');
older.set('silk-assets.js','export default '+JSON.stringify(oldArt)+';\n');
entries.forEach((name,i)=>older.set(name,unversioned[i]));
applyFilterPalette(older,assets[key]);
assert.deepEqual(older,mods);
assert.throws(()=>applyFilterPalette(older,assets[key]),/Unexpected filter styles/);
const nav=assets['/cc-nav-16.mjs'];
assert.ok(nav.includes('other.hreflang') && nav.includes('ccu-language'));
assert.ok(nav.includes('ar?"English":"العربية"'));
assert.doesNotMatch(nav,/languages = group/);
assert.ok(assets['/cc-interface-16.mjs'].includes('/cc-nav-16.mjs'));
const header=assets['/cc-header-16.css'];
assert.match(header,/cc-field-left 8s linear infinite/);
assert.match(header,/linear-gradient\(to bottom|linear-gradient\(180deg|linear-gradient\(\s*(?:rgba|#)/);
assert.ok(read('components/HomePage.tsx').includes('cc-hero-25.mjs'));
for(const name of names) assert.ok(read('ops/silk-19/build-assets.mjs').includes('"'+name+'"'));
console.log('Pass: guarded toolbar update, both layouts, language link, gradient, retained hero and prior assets');
