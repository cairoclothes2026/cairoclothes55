import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceStep } from '../lib/price-step.ts';

test('sale steps preserve the discount and require an affirmative decision', () => {
  assert.deepEqual(priceStep(100, 20, 1), { sale:80, next:90, base:112.5 });
  assert.deepEqual(priceStep(100, 20, -1), { sale:80, next:70, base:87.5 });
  assert.equal(priceStep(0, 0, -1), null);
  assert.equal(priceStep(100, 100, 1), null);
  assert.equal(priceStep(10000000, 0, 1), null);
  const panel = readFileSync('components/StoreProductManager.tsx', 'utf8');
  assert.ok(panel.includes('if (window.confirm(prompt)) void savePrice(product, result.base)'));
  assert.doesNotMatch(panel, /onBlur=.{0,80}savePrice|onClick=.{0,40}void savePrice/);
});
