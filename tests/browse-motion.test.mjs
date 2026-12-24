import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {poseAt} from '../public/cc-scene-17.mjs';
import {applyBrowse17} from '../ops/silk-19/adapt-browse.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('Both locales include the initial menu, current styles and the journey strip',()=>{
  for(const l of ['(default)','[locale]']){
    const src=read('app/'+l+'/layout.tsx');
    for (const asset of ['header-17.css','interface-17.css','interface-17.mjs','strip-17.css?v=4'])
      assert.ok(src.includes('/cc-'+asset));
  }
  for(const name of ['Discovery','PageNavigation']){
    const src=read('components/'+name+'.tsx');
    assert.doesNotMatch(src,/cc-mobile-notifications|<Bell\b/);
    assert.match(src,/className="ccu-trigger" popoverTarget=/);
  }
  assert.match(read('components/home/HomeSections.tsx'),/<ol aria-hidden="true">/);
  assert.match(read('components/PageNavigation.tsx'),/ref=\{markDockReady\}/);
  assert.match(read('public/cc-nav-17.mjs'),/!dock\.hasAttribute\("data-cc-dock-ready"\)/);
  assert.ok(read('public/cc-interface-17.mjs').includes('/cc-nav-17.mjs?v=3'));
  assert.doesNotMatch(read('app/storefront.css'),/var\(--cc-interactive-\w+,\s*revert-layer/);
  assert.throws(()=>applyBrowse17(new Map(),{}),/Unexpected v16/);
});

test('The compact strip moves by one list width, right in Arabic and left in English',()=>{
  const css=read('public/cc-strip-17.css');
  assert.match(css,/\.cc-strip\s*\{\s*--steps-end:\s*-50%/);
  assert.match(css,/\.cc-home\[lang="ar"\] \.cc-strip\s*\{\s*--steps-end:\s*50%/);
  const motion=css.split('@keyframes cc-steps')[1].split('@media')[0];
  assert.match(motion,/from\s*\{\s*transform:\s*translateX\(0\)/);
  assert.match(motion,/to\s*\{\s*transform:\s*translateX\(var\(--steps-end\)\)/);
  assert.match(css,/animation:\s*cc-steps [\d.]+s linear infinite/);
  assert.match(css,/prefers-reduced-motion: reduce/);
  assert.match(css,/animation-play-state: paused/);
  const sections=read('components/home/HomeSections.tsx');
  const strip=sections.split('function JourneyStrip')[1].split('export function VisitSection')[0];
  assert.doesNotMatch(strip+css,/cc-strip-toggle|Pause steps animation|<input|<button/);
  assert.match(strip,/<ol>\{items\}<\/ol>\s*<ol aria-hidden="true">\{items\}<\/ol>/);
});

test('A single edge-to-edge strip stays above search and filters even with zero results',()=>{
  const src=read('components/Discovery.tsx');
  assert.equal(src.match(/<JourneyStrip\b/g)?.length,1);
  assert.match(src,/cc-mobile-categories[\s\S]*<JourneyStrip[\s\S]*cc-mobile-search[\s\S]*id="cc-filters"/);
  const css=read('public/cc-strip-17.css');
  assert.doesNotMatch(src+css,/cc-strip-row/);
  assert.doesNotMatch(read('components/home/home.css'),/\.cc-home-first-screen > \.cc-journey\s*\{\s*display:\s*none/);
  assert.match(css,/\.cc-home-first-screen > \.cc-strip\s*\{[^}]*width:\s*100%;\s*margin:\s*0;\s*border-radius:\s*0;/);
});

test('Both menu renderers and footer omit retired content on first render',()=>{
  const nav=read('public/cc-nav-17.mjs');
  assert.doesNotMatch(nav+read('components/Discovery.tsx'),/أحدث القطع|Latest arrivals|ccu-latest|fillArrivals/);
  assert.doesNotMatch(read('components/StorefrontFooter.tsx'),/garment-credits\.txt/);
  assert.match(nav,/ccu-account/);
  assert.match(read('app/[locale]/about/page.tsx'),/قم بإنشاء صفحة لمحلك/);
});

test('Feet match the moving street during stance across all five cycles at 60 and 120 Hz',()=>{
  assert.deepEqual(poseAt(0),poseAt(900));
  for (const hz of [60,120]) checkGait(hz);
});

function checkGait(hz) {
  const samples=37.5*hz, distance=7920/samples;
  const steps=[0,0,0];
  let flat=0,flex=0;
  for(let i=0;i<samples;++i) {
    const now=poseAt(i*24/hz),next=poseAt((i+1)*24/hz);
    for(const [j,p] of now.entries()){
      assert.equal(p.origin,648+170*j);
      for(const [k,l] of p.legs.entries()){
        const after=next[j].legs[k];
        if(after.q<l.q)steps[j]++;
        assert.ok(l.clearance>=-1e-6);
        if(l.q<.425){
          assert.ok(l.bend>=0&&l.bend<12);
          if(l.bend>.1)flex++;
        }
        if(l.q<.60)assert.ok(Math.abs(l.clearance)<1e-6);
        if(l.q>=.095&&after.q<=.42&&after.q>l.q) {
          const dx=(after.ax-818)/after.scale-(l.ax-818)/l.scale;
          assert.ok(Math.abs(dx-distance*Math.cos(Math.PI/6))<1e-6);
          assert.ok(Math.abs(after.z-l.z+distance*.5)<1e-6);
          ++flat;
        }
      }
    }
  }
  assert.deepEqual(steps,[50,60,50]);
  assert.ok(flat>samples&&flex>samples);
}
