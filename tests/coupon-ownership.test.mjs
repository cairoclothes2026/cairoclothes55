import assert from 'node:assert/strict';
import test from 'node:test';
import { filterDemoCoupons } from '../lib/demo-filter.ts';

test('catalog coupons are limited to visible products owned by the issuing store', () => {
  const visibleStores = new Set(['a', 'b']);
  const productStores = new Map([['item', 'a']]);
  const own = { store_id: 'a', product_id: 'item' };
  const storeWide = { store_id: 'b', product_id: null };
  const rows = [own, storeWide, { store_id: 'b', product_id: 'item' },
    { store_id: 'a', product_id: 'hidden' }, { store_id: 'hidden', product_id: null }];
  assert.deepEqual(filterDemoCoupons(rows, visibleStores, productStores), [own, storeWide]);
});
