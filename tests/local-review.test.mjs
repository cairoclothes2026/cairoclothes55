import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectText,review} from '../scripts/local-review.mjs';

test('release review classifies risky presentation leftovers without printing their values', () => {
  assert.deepEqual(inspectText('Lorem ipsum\nconsole.debug("example")\n/images/cairo-shopping-hero.png'),
    ['sample-copy','debug-output','retired-asset']);
  assert.deepEqual(inspectText('تعذر التحميل\n/images/cc-walk-frame-17-3.webp'),[]);
});

test('review inventory only reads project source and public assets, without user data or network', () => {
  const data = review();
  assert.deepEqual(data.issues,[]);
  assert.ok(data.routes.length>=10 && data.assets.count>=80);
  assert.ok(data.routes.some(row => row.file==='app/api/stores/route.ts' && row.methods.includes('POST')));
  for (const file of data.assets.noLiteralReference) assert.match(file,/^public\//);
  assert.doesNotMatch(JSON.stringify(data), /@|(?:^|\/)\.env|(?:sb_secret_|https?:\/\/)/);
  assert.equal(Object.keys(data.prompts).length,4);
});
