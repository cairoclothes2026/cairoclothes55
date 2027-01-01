import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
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
  assert.ok(read('public/cc-interface-17.mjs').includes('/cc-nav-17.mjs?v=6.1'));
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

test('The single edge-to-edge guide precedes the phone film, search and filters',()=>{
  const src=read('components/Discovery.tsx');
  assert.equal(src.match(/<JourneyStrip\b/g)?.length,1);
  assert.match(src,/<Hero locale=\{locale\} \/>\s*<JourneyStrip locale=\{locale\} \/>\s*<\/div>[\s\S]*cc-mobile-search[\s\S]*id="cc-filters"/);
  const home=read('components/home/home.css');
  assert.match(home,/@media \(max-width: 600px\) \{\s*\.cc-home-first-screen \{\s*display: flex;\s*flex-direction: column;[^}]*\}[^{}]+section\.cc-hero \{\s*order: 1;[^}]*aspect-ratio: 16 \/ 9;/);
  assert.match(home,/section\.cc-hero \.cc-hero-media :is\(img, video\)[^{]*\{[^}]*object-fit: cover;/);
  const phoneHero=home.match(/section\.cc-hero \{\s*order: 1;[^}]+/)[0];
  assert.match(phoneHero,/width: 100%;/);
  assert.match(phoneHero,/margin: 0;/);
  assert.match(phoneHero,/border-radius: 0;/);
  assert.match(home,/\.cc-mobile-search \{\s*display: flex;[^}]*margin: 0;/);
  assert.equal(home.match(/section\.cc-hero\s*\{/g)?.length,1);
  assert.doesNotMatch(home,/min-height: clamp\(235px, 64vw, 300px\)|object-position: center 38%/);
  assert.match(src,/<JourneyStrip locale=\{locale\} \/>\s*<\/div>\s*\{searchPending[\s\S]*?<\/form>\}\s*\{campaign\?\.enabled/);
  const nav=read('public/cc-nav-17.mjs');
  assert.match(nav,/case "categories"[\s\S]*?toggle\.click\(\)[\s\S]*?cc-mobile-filter-categories button/);
  assert.doesNotMatch(nav,/\.cc-mobile-categories\b/);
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
  assert.match(css,/\.cc-chips button\[aria-pressed="true"\]:not\(:active,:focus-visible\)\s*\{[^}]*outline: 2px solid var\(--orange\)/);
});

test('Phone category filters share the catalog state and never render the old photo row',()=>{
  const home=read('components/Discovery.tsx');
  const css=read('components/home/home.css');
  const group=home.split('const mobileCategories = (')[1].split('</div>')[0];
  assert.match(group,/aria-pressed=\{category === null\}.*setCategory\(null\)/);
  assert.match(group,/t\(locale, 'الكل', 'All'\)/);
  assert.match(group,/CATEGORY_IDS\.map[\s\S]*toggleCategory\(id\)[\s\S]*CATEGORY_LABEL\[id\]\[locale\]/);
  assert.match(home.split('id="cc-filters"')[1].split('</fieldset>')[0],/\{mobileCategories\}\s*<div className="cc-price">/);
  assert.match(home,/!showSearch && !searchPending && \(\s*<details className="cc-category-filter-only">[\s\S]*?\{mobileCategories\}\s*<\/details>/);
  assert.match(css,/\.cc-mobile-filter-categories\.cc-chips\s*\{[^}]*grid-template-columns: repeat\(4,/);
  assert.doesNotMatch(home+css+read('public/cc-header-17.css'),/cc-mobile-categories|cc-category-panorama|cairo-terrace-781/);
});

test('The hero is one silent endless film over its own first frame',()=>{
  const hero=read('public/cc-hero-25.mjs');
  assert.ok(read('components/HomePage.tsx').includes('/cc-hero-25.mjs?v=2'));
  assert.match(hero,/video\.muted = video\.loop = video\.playsInline/);
  assert.ok(hero.includes("fetch('/cc-walk-25.webm')"));
  // It rests off screen and in background tabs. The owner asked for no button on it, so a
  // browser that refuses to start it keeps the picture.
  assert.match(hero,/!visible \|\| document\.hidden\) video\.pause\(\)/);
  assert.doesNotMatch(hero,/button|pausedAt/);
  assert.match(hero,/error\.name === 'NotAllowedError'\) close\(\)/);
  // The film fades out at its top: the picture must not stay behind it, but must return without it.
  assert.match(hero,/requestVideoFrameCallback\(uncover\)/);
  assert.ok(hero.includes("still.style.opacity = '0'")&&hero.includes("still.style.opacity = '';"));
  // WebM with a VP9 track and no sound, light enough for visitors to fetch whole.
  const film=readFileSync(new URL('../public/cc-walk-25.webm',import.meta.url));
  assert.equal(film.readUInt32BE(0),0x1a45dfa3);
  const head=film.subarray(0,2000).toString('latin1');
  assert.ok(head.includes('webm')&&head.includes('V_VP9')&&!/A_(?:OPUS|VORBIS)/.test(head));
  // Each round is added exactly where the last one ends, so the script must know the length.
  const length=film.readDoubleBE(film.indexOf(Buffer.from([0x44,0x89,0x88]))+3)/1000;
  const [,frames,rate]=hero.match(/const seconds = (\d+) \/ (\d+);/);
  assert.ok(Math.abs(length-frames/rate)<=.001,length+' seconds');
  assert.match(hero,/track\.timestampOffset = added\+\+ \* seconds;/);
  assert.ok(film.length<12e6);
});

test('Phones load a visible hero only, with no film for reduced motion or data saving',()=>{
  const hero=read('public/cc-hero-25.mjs');
  assert.match(hero,/return playable && motion\.matches && !navigator\.connection\?\.saveData &&\s*\(phone\.matches \|\| \(lang === 'ar' \? wideAR : wideEN\)\.matches\)/);
  assert.match(hero,/phone = matchMedia\('\(max-width: 600px\)'\)/);
  assert.match(hero,/if \(!phone\.matches && canPlay\([^\n]+\)\) loadFilm\(\)\.catch/);
  assert.match(hero,/if \(visible && !loading\) void init\(\)/);
  assert.match(hero,/wideAR = matchMedia\('\(min-width: 621px\)'\)/);
});

test('The hero film and picture share one frame that keeps the family whole and clear of the words',()=>{
  const css=read('components/home/home.css').replaceAll('\r\n','\n');
  assert.ok(css.includes(".cc-home[lang='en'] .cc-hero-media :is(img, video) { transform: scaleX(-1); }"));
  const [,high,half,share]=css.match(/--cc-film: min\(max\((\d+\.\d)cqh, (\d+)cqw\), var\(--cc-family-end\) \/ (\.\d+)\);/);
  const [,keep]=css.match(/--cc-cut: min\(0px, 100cqh - (\.\d+) \* var\(--cc-film\)\);/);
  const [,family]=css.match(/inset-inline: auto min\(0px, var\(--cc-family-end\) - (\.\d+) \* var\(--cc-film\)\);/);
  // The film stays a pixel shorter, so the picture remains the page's main paint.
  assert.match(css,/\.cc-hero-media video \{ inset-block-end: 1px; height: calc\(var\(--cc-film\) \/ 1\.5 \+ var\(--cc-cut\) - 1px\); \}/);
  assert.match(css,/inset-block: auto 0;[^}]*width: calc\(2 \* var\(--cc-film\)\); max-width: none; height: calc\(var\(--cc-film\) \/ 1\.5 \+ var\(--cc-cut\)\);/);
  assert.match(css,/\.cc-hero-media :is\(img, video\) \{ object-fit: cover; object-position: 0 top; \}/);
  // Behind the words the street stays visible: one light shade in each language, no more.
  const shades=[...css.matchAll(/\.cc-hero-media::after \{ content: ''; background: linear-gradient\(to (?:left|right), rgb\(37 36 34 \/ (\.\d+)\)/g)].map(m=>+m[1]);
  assert.equal(shades.length,2);
  assert.ok(shades.every(shade=>shade<=.35));
  const stops=[...css.matchAll(/--cc-family-end: min\((\d+)cqw, 100cqw - (\d+)px\);/g)].map(m=>[+m[1],+m[2]]);
  assert.equal(stops.length,2);
  // Hero sizes from a small laptop to a very wide screen, for both languages.
  for(const [part,words] of stops)for(const [W,H] of [[1009,479],[1265,444],[1366,379],[1425,574],[1536,445],[1905,754],[2545,960],[3440,1015]]){
    const end=Math.min(W*part/100,W-words),film=Math.min(Math.max(high/100*H,half/100*W),end/share),slide=Math.min(0,end-family*film),cut=Math.min(0,H-keep*film);
    assert.ok(slide+family*film<=end+.01&&W-end>=words,`words ${W}x${H}`);
    assert.ok(-slide<=.081*film,`slide ${W}x${H}`);
    // The heads start 2% into the picture, below its 200 added rows.
    assert.ok(H-film/1.5-cut+film/1.5*(200+.018*1080)/1280>0,`heads ${W}x${H}`);
    assert.ok(2*film+slide>=W-.01,`street ${W}x${H}`);
  }
  // The long Arabic line, 43.4vw up to 730px, keeps clear of the family too.
  const [,most,least,line]=css.match(/--cc-family-end: min\((\d+)cqw, max\((\d+\.\d)cqw, 100cqw - (\d+)px\)\);/).map(Number);
  for(const W of [1500,1536,1600,1700,1720,1800,1905,2545]){
    const end=Math.min(W*most/100,Math.max(W*least/100,W-line));
    assert.ok(W-end-Math.min(.434*W,730)>=10,`line ${W}`);
  }
  for(const [width,lang] of [[621,'ar'],[861,'en']]){
    const block=css.split(`@media (min-width: ${width}px) and (orientation: portrait) {\n`)[1].split('\n}\n')[0];
    assert.match(block,new RegExp(`\\[lang='${lang}'\\] \\.cc-hero \\.cc-hero-copy \\{\\s*width: 100%; align-content: start`));
    // Tall screens sink the film rather than let the heads reach the words above them.
    assert.match(block,/:is\(img, video\) \{\s*--cc-film: 100cqw; --cc-cut: 0px; inset-block: auto min\(0px, 100cqh - 56\.25cqw - \d+px\)/);
  }
});

test('The phone page holds the place of what loads later, so nothing jumps',()=>{
  const home=read('components/Discovery.tsx');
  // The server renders the phone's rows: three products from one shop, then three from the next.
  assert.match(home,/useSyncExternalStore\(subscribeGridWidth, gridColumns, \(\) => 3\)/);
  assert.match(home,/const searchPending = !showSearch && !settingsFailed && !\(authReady && searchSettings\);/);
  for(const name of ['cc-mobile-search','cc-size-row'])
    assert.ok(home.includes(`{searchPending && <div className="${name}" aria-hidden="true" />}`),name);
  const tools=read('components/home/discovery-tools.css');
  assert.match(tools,/@media \(scripting: none\) \{ \.cc-home :is\(\.cc-mobile-search, \.cc-size-row\):empty \{ display:none; \} \}/);
  assert.match(tools,/  \.cc-size-row:empty \{ min-height:44px; \}/);
  // The area list moves into the phone toolbar, so its first place must not take space there.
  assert.match(read('components/store-directory-area.css'),/\(scripting: enabled\) \{[^}]*\.cc-area\.cc-store-area \{ display: none; \}/);
});

test('current dock and menu assets match the release probe and both locales', () => {
  const probe = read('ops/silk-19/consumer.js');
  for (const url of ['/cc-header-17.css?v=2.1','/cc-strip-17.css?v=4','/cc-interface-17.css?v=6.1', '/cc-interface-17.mjs?v=6.1', '/cc-nav-17.mjs?v=6.1']) {
    // The worker matches a marker in the HTML. All query revisions must serve
    // the same underlying asset and the HTML must contain that marker.
    const marker = [...probe.matchAll(/"(\/cc-[^"]+\?v=[\d.]+)"/g)]
      .map(match => match[1]).find(path => path.split('?')[0] === url.split('?')[0]);
    assert.ok(marker && (url === marker || url.startsWith(marker + '.')), url);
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

