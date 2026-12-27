import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {poseAt} from '../public/cc-scene-17.mjs';
import {applyBrowse17} from '../ops/silk-19/archive/adapt-browse.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('Both locales include the initial menu, current styles and the journey strip',()=>{
  for(const l of ['(default)','[locale]']){
    const layout=read('app/'+l+'/layout.tsx');
    assert.ok(layout.includes('<StorefrontStyles />'));
    const src=layout + read('components/StorefrontStyles.tsx');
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
  assert.ok(read('public/cc-interface-17.mjs').includes('/cc-nav-17.mjs?v=6'));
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

test('The single edge-to-edge guide precedes the mobile categories, search and filters',()=>{
  const src=read('components/Discovery.tsx');
  assert.equal(src.match(/<JourneyStrip\b/g)?.length,1);
  assert.match(src,/<Hero locale=\{locale\} \/>\s*<JourneyStrip locale=\{locale\} \/>\s*<section className="cc-mobile-categories"[\s\S]*cc-mobile-search[\s\S]*id="cc-filters"/);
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

test('Bilingual visit steps, category selection and live comparison progress work without waiting for motion',()=>{
  const questions=read('components/home/VisitQuestions.tsx');
  const guide=questions.split('<details>')[1].split('</details>')[0];
  assert.match(guide,/إزاي أستخدم الموقع؟/);
  assert.match(guide,/How do I use the site\?/);
  assert.match(guide,/<ol className="cc-visit-steps">/);
  assert.equal(guide.match(/<li>\{t\(locale,/g)?.length,4);
  const home=read('components/Discovery.tsx');
  assert.match(home,/className="cc-compare-count" aria-live="polite" aria-atomic="true"/);
  assert.ok(home.includes("{nf.format(compare.length)}{t(locale, ' من ', ' of ')}{nf.format(MAX_COMPARE)}"));
  assert.equal(home.match(/aria-pressed=\{category === id\}/g)?.length,2);
  const css=read('public/cc-interface-17.css');
  assert.match(css,/\.cc-compare-count\s*\{[^}]*color: var\(--green\);[^}]*background: var\(--orange\);/);
  assert.match(css,/\.cc-mobile-categories,\.cc-chips\) button\[aria-pressed="true"\]:not\(:active,:focus-visible\)\s*\{[^}]*outline: 2px solid var\(--orange\)/);
});

test('Independent short eye movements lead the head and end in the original resting pose',()=>{
  const hero=read('public/cc-hero-17.mjs');
  assert.ok(read('components/HomePage.tsx').includes('/cc-hero-17.mjs?v=4'));
  assert.ok(hero.includes('./cc-scene-17.mjs?v=4'));
  const counts=[0,0,0],firstGlance=[0,0,0],firstHead=[0,0,0];
  let previous=poseAt(0);
  for(let n=1;n<=4500;n++){
    const frame=poseAt(n/5);
    for(const [i,p] of frame.entries()){
      const distance=Math.hypot(...p.gaze);
      assert.ok(distance<1);
      if(distance>0&&!Math.hypot(...previous[i].gaze))counts[i]++;
      if(distance>0&&!firstGlance[i])firstGlance[i]=n;
      if(Math.hypot(...p.head)>0&&!firstHead[i])firstHead[i]=n;
      assert.ok(Math.hypot(p.gaze[0]-previous[i].gaze[0],p.gaze[1]-previous[i].gaze[1])<.11);
    }
    previous=frame;
  }
  assert.deepEqual(counts,[8,6,10]);
  assert.ok(firstGlance.every((when,i)=>firstHead[i]>when));
  assert.ok(previous.every(p=>!Math.hypot(...p.gaze,...p.head)));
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

test('heel strike and toe-off meet the ground smoothly at a wide desktop focal length', () => {
  const lens = 5200, dt = .001;
  const start = poseAt(0, lens);
  assert.deepEqual(start, poseAt(900, lens));
  for (const [i, actor] of start.entries()) {
    const period = 180 / actor.a.cycles;
    for (const [j, leg] of actor.legs.entries()) {
      const sample = frame => poseAt(frame, lens)[i].legs[j];
      const strike = period * (1 - leg.q);
      const push = strike + period * .60;
      assert.ok(sample(strike).angle > 0 && sample(push).angle < 0);
      assert.ok(sample(strike + period * .8).clearance > 0);
      for (const frame of [strike, push]) {
        const contact = sample(frame);
        assert.ok(Math.abs(contact.clearance) < 1e-6);
        // Both one-sided velocities must match the street as support changes.
        for (const step of [-dt, dt]) {
          const adjacent = sample(frame + step);
          const dx = (adjacent.ax - 818) / adjacent.scale - (contact.ax - 818) / contact.scale;
          const speed = 7920 / 900;
          assert.ok(Math.abs(dx / step - speed * Math.cos(Math.PI / 6)) < .02);
          assert.ok(Math.abs((adjacent.z - contact.z) / step + speed * .5) < .02);
          assert.ok(Math.abs(adjacent.clearance / step) < .01);
          assert.ok(Math.abs((adjacent.angle - contact.angle) / step) < .001);
        }
      }
    }
  }
});

test('current dock and menu assets match the release probe and both locales', () => {
  const probe = read('ops/silk-19/consumer.js');
  for (const url of ['/cc-header-17.css?v=2','/cc-strip-17.css?v=4','/cc-interface-17.css?v=6', '/cc-interface-17.mjs?v=6', '/cc-nav-17.mjs?v=6']) {
    assert.ok(probe.includes(url));
    if (url.includes('-nav-')) assert.ok(read('public/cc-interface-17.mjs').includes(url));
    else for (const locale of ['(default)', '[locale]']) {
      const layout = read('app/' + locale + '/layout.tsx');
      if (url.includes('.css')) {
        assert.ok(layout.includes('<StorefrontStyles />'));
        assert.ok(read('components/StorefrontStyles.tsx').includes(url));
      } else assert.ok(layout.includes(url));
    }
  }
});

test('menus keep their real links inert on exit and shorten an interrupted slide', () => {
  const home = read('components/Discovery.tsx');
  assert.match(home, /id="cc-mobile-more"[^>]+hidden=\{!mobileMoreOpen\} inert=\{!mobileMoreOpen\}/);
  assert.doesNotMatch(read('public/cc-interface-17.mjs'), /cloneNode|data-cc-exit/);
  const nav = read('public/cc-nav-17.mjs');
  assert.match(nav, /const side = ar \? 1 : -1/);
  assert.match(nav, /\(out \? 220 : 300\) \* Math\.min\(1, Math\.abs\(end - start\)\)/);
  assert.match(nav, /reduce\.matches \|\| !dialog\.animate/);
  const css = read('public/cc-interface-17.css');
  assert.match(css, /transition-property:opacity,translate,display,overlay;\s*transition-duration:220ms/);
  assert.match(css, /\.cc-mobile-more:not\(\[hidden\]\),#page-more:popover-open[^{]*\{[^}]*transition-duration:300ms/);
  assert.match(css, /\.cc-filters\.is-mobile-open\s*\{[^}]*transition-duration:270ms/);
});

test('heart and comparison motion skip restored state and respect reduced motion', async t => {
  const { flyToComparison, pulseHeart } = await import('../components/home/product-motion.ts');
  const reduce = { matches: true };
  t.after(() => { delete globalThis.window; });
  globalThis.window = { matchMedia: () => reduce };
  const button = {
    isConnected: true, getAttribute: () => 'true',
    querySelector: () => assert.fail('should not start a pulse'),
    closest: () => assert.fail('should not read card geometry'),
  };
  pulseHeart(button);
  flyToComparison(button);
  reduce.matches = false;
  flyToComparison({ ...button, isConnected: false });
  flyToComparison({ ...button, getAttribute: () => 'false' });
  const home = read('components/Discovery.tsx');
  assert.match(home, /if \(!isSaved\) pulseHeart\(event\.currentTarget\)/);
  assert.match(home, /if \(!isCompared\) compareSource\.current = event\.currentTarget/);
});

test('comparison feedback is short, interruptible and stops when motion is disabled', async t => {
  const { pulseComparisonCount } = await import('../components/home/product-motion.ts');
  const setting = Object.assign(new EventTarget(), { matches: false });
  globalThis.window = { matchMedia: () => setting };
  t.after(() => { delete globalThis.window; });
  let runs = 0, stops = 0;
  const count = { animate(frames, options) {
    assert.deepEqual(frames[0], frames.at(-1));
    assert.ok(options.duration <= 250);
    runs++;
    return { cancel() { stops++; } };
  }};
  pulseComparisonCount(count)();
  pulseComparisonCount(count);
  setting.matches = true;
  setting.dispatchEvent(new Event('change'));
  assert.equal(stops, 2);
  pulseComparisonCount(count);
  assert.equal(runs, 2);
});

test('mobile filters can be closed by keyboard and selected categories have a visible check', () => {
  const source = read('components/Discovery.tsx');
  assert.match(source, /e\.key === 'Escape'.*dismissFilters\(\)/);
  assert.match(source, /filtersButton\.current\?\.focus/);
  assert.match(source, /setMobileFiltersOpen\(open => !open\)/);
  assert.match(source, /className="cc-filters-close" onClick=\{dismissFilters\}/);
  assert.equal(source.match(/category === id && <Check/g)?.length, 2);
  assert.match(source, /aria-describedby=\{budgetRejected \? 'cc-budget-hint'/);
  const css = read('components/home/home.css');
  assert.match(css, /\.cc-home \.cc-grid \.cc-contact-row \.cc-whatsapp \{ min-height: 44px/);
  assert.match(css, /\.cc-home \.cc-compare-btn,\s*\.cc-home \.cc-store-link \{ min-height: 44px/);
});
