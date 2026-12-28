import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('mobile category and discovery cards use two wide tracks on phones', () => {
  for (const [file, selector] of [['app/catalog-pages.css', '.cc-category-page .cc-products-grid'], ['components/home/home.css', '.cc-home .cc-grid']]) {
    const css = readFileSync(file, 'utf8').replaceAll(/\s+/g,' ');
    const at = css.indexOf(selector + ' { grid-template-columns: repeat(2,');
    assert.ok(at > 0, file);
    assert.match(css.slice(0, at).split('@media').pop(), /max-width: 600px/);
  }
  assert.doesNotMatch(readFileSync('components/home/discovery-tools.css', 'utf8'), /\.cc-grid\s*\{[^}]*grid-template-columns/);
  const grid = readFileSync('components/Discovery.tsx', 'utf8').split('function gridColumns()')[1];
  assert.match(grid, /^\s*\{\s*if \(window\.matchMedia\('\(max-width: 860px\)'\)\.matches\) return 2;/);
});

test('a phone product page keeps the price and the shop contact above the dock', () => {
  const page = readFileSync('components/ProductProfile.tsx', 'utf8');
  const bar = page.match(/<aside className="cc-product-bar".*?<\/aside>/s)?.[0] ?? '';
  assert.match(bar, /\{price\}/);
  assert.match(bar, /<WhatsAppLink compact/);
  // A shop without a number gets no empty bar.
  assert.match(page, /storeContactAction\(store\.whatsapp, phone, locale, product\) && \(\s*<aside/);
  const css = readFileSync('components/home/home.css', 'utf8').replaceAll('\r\n', '\n');
  assert.match(css, /\n\.cc-product-bar \{ display: none; \}/);
  const phone = css.split('\n.cc-product-bar { display: none; }\n')[1].split('\n}\n')[0];
  assert.match(phone, /^@media \(max-width: 760px\)/);
  assert.match(phone, /position: fixed; inset-inline: 0; bottom: var\(--cc-bottom/);
  assert.match(phone, /padding-block-end: calc\(var\(--cc-bottom, 0px\) \+ var\(--cc-product-bar\)\)/);
});

test('the repeated store header is hidden by a selector that browsers accept', () => {
  const css = readFileSync('app/storefront.css', 'utf8');
  assert.ok(css.includes('.store-page-header:has(>.brand+a[href$="/stores"]:last-child)'));
  // :has() inside :has() is invalid, and :is() drops it without an error.
  for (const [at] of [...css.matchAll(/:has\(/g)].map(hit => [hit.index])) {
    let depth = 0, end = at + 4;
    do { depth += css[end] === '(' ? 1 : css[end] === ')' ? -1 : 0; end++; } while (depth && end < css.length);
    assert.doesNotMatch(css.slice(at + 5, end), /:has\(/);
  }
});
