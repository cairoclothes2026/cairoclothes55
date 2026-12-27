import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('mobile category and discovery cards keep three tracks on narrow phones', () => {
  for (const [file, selector] of [['app/catalog-pages.css', '.cc-category-page .cc-products-grid'], ['components/home/home.css', '.cc-home .cc-grid']]) {
    const css = readFileSync(file, 'utf8').replaceAll(/\s+/g,' ');
    const at = css.indexOf(selector + ' { grid-template-columns: repeat(3,');
    assert.ok(at > 0, file);
    assert.match(css.slice(0, at).split('@media').pop(), /max-width: 600px/);
  }
  assert.doesNotMatch(readFileSync('components/home/discovery-tools.css', 'utf8'), /\.cc-grid\s*\{[^}]*grid-template-columns/);
  const grid = readFileSync('components/Discovery.tsx', 'utf8').split('function gridColumns()')[1];
  assert.match(grid, /^\s*\{\s*if \(window\.matchMedia\('\(max-width: 600px\)'\)\.matches\) return 3;/);
});
