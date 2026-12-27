import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../components/' + file, import.meta.url), 'utf8');

test('both store lists keep filters usable while results are busy, including the mobile portal', () => {
  for (const component of ['StoreDirectory.tsx', 'OnlineStoresPreview.tsx']) {
    const page = read(component);
    assert.match(page, /<StoreListing\b[\s\S]+<StoreAreaSelect\b[\s\S]+<StoreTiles\b[\s\S]+<\/StoreTiles>[\s\S]+<\/StoreListing>/);
  }
  const controls = read('StoreAreaSelect.tsx');
  assert.match(controls, /onSubmit=\{event => \{ if \(!event.defaultPrevented\) start\(\)/);
  assert.match(controls, /navigation\?\.start\(id\);\s+window.location.assign\(url\)/);
  assert.match(controls, /aria-busy=\{pending\} inert=\{pending\}/);
  assert.match(controls, /role="status"[\s\S]+جارٍ تحميل المحلات[\s\S]+Loading stores/);
  assert.match(controls, /Children.count\(children\) === 0/);
});

test('back navigation and cancelled loads restore the list and motion preference is respected', () => {
  const controls = read('StoreAreaSelect.tsx');
  assert.match(controls, /setTimeout\(reset, \d+\)/);
  assert.match(controls, /addEventListener\('pageshow', reset\)/);
  assert.match(controls, /removeEventListener\('pageshow', reset\)/);
  const css = read('store-directory-area.css');
  assert.match(css, /\.cc-store-tiles\[aria-busy=true\] > a > \* \{ visibility: hidden/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s+\.cc-store-tiles\[aria-busy=true\] [^{]+\{ animation: cc-store-wait/);
});
