import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const home = read('components/Discovery.tsx');
const inner = read('components/PageNavigation.tsx');
const nav = read('public/cc-nav-17.mjs');
const css = read('public/cc-interface-17.css');

test('the phone dock places Stores and Online before Home, Discover and Favorites in either direction', () => {
  const dock = home.match(/<nav className="cc-mobile-tabbar".*?<\/nav>/s)?.[0] ?? '';
  const links = inner.match(/const links = \[(.*?)\];/s)?.[1] ?? '';
  assert.deepEqual([...dock.matchAll(/<a [^<]*><(\w+) /g)].map(hit => hit[1]),
    ['HomeIcon', 'Search', 'Heart', 'StoreIcon', 'ShoppingBag']);
  assert.deepEqual([...links.matchAll(/Icon: (\w+)/g)].map(hit => hit[1]),
    ['Home', 'Search', 'Heart', 'Store', 'ShoppingBag']);
  const phone = css.match(/@media screen and \(max-width:600px\) \{(.*?)\n\}/s)?.[1] ?? '';
  assert.match(phone, /\.cc-home \.cc-mobile-tabbar,\.persistent-dock\)\s*\{[^}]*direction:\s*ltr;[^}]*grid-template-columns:\s*repeat\(5,/);
  assert.match(phone, /a\[href\$="\/stores"\]\s*\{\s*order:\s*-2/);
  assert.match(phone, /a\[href\$="\/online-stores"\]\s*\{\s*order:\s*-1/);
  assert.match(phone, /button\[aria-controls="cc-mobile-more"\],[^{]*button\[popovertarget="page-more"\]\s*\{\s*display:\s*none/);
});

test('comparison stays in the product controls, tray and menu, without inserting another dock tab', () => {
  assert.doesNotMatch(nav + css, /ccu-compare|dock\.append\(|current\.compare\b/);
  assert.match(nav, /case "compare": comparePieces\(\)/);
  assert.match(home, /cc-compare-btn/);
  assert.match(home, /cc-compare-go/);
});

test('comparison contact actions keep the shared high-contrast WhatsApp palette', () => {
  const styles = read('components/home/home.css');
  assert.match(read('components/home/ComparisonPanel.tsx'), /<WhatsAppLink\b/);
  assert.match(read('app/globals.css'), /\.cc-whatsapp\s*\{[^}]*background:\s*var\(--green\);[^}]*color:\s*var\(--paper\)/);
  assert.doesNotMatch(styles, /\.cc-compare-panel a\s*\{/);
  assert.match(styles, /\.cc-compare-panel a:not\(\.cc-whatsapp\)/);
  assert.match(css, /\.cc-compare-panel \.cc-whatsapp:hover:not\(:active,:focus-visible\)[^{]*\{[^}]*--cc-interactive-ink:\s*var\(--paper\);[^}]*--cc-interactive-surface:\s*var\(--green\)/);
});
