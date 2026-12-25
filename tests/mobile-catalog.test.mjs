import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('mobile category and discovery cards have two tracks', () => {
  for (const [file, selector] of [['app/catalog-pages.css', '.cc-category-page .cc-products-grid'], ['components/home/home.css', '.cc-home .cc-grid']]) {
    const css = readFileSync(file, 'utf8').replaceAll(/\s+/g,' ');
    const at = css.indexOf(selector + ' { grid-template-columns: repeat(2,');
    assert.ok(at > 0, file);
    assert.match(css.slice(0, at).split('@media').pop(), /max-width: 600px/);
  }
});
