import assert from 'node:assert/strict';
import test from 'node:test';
import { directoryInventory, directoryResults } from '../lib/directory-inventory.ts';

test('directory sends one cover and count per published store/category, not whole product records', () => {
  const stores = [{ id: 'a', image: 'all-a', products: 3 }, { id: 'b', image: 'all-b', products: 1 }, { id: 'empty', products: 0 }];
  const inventory = JSON.parse(JSON.stringify(directoryInventory([
    { storeId: 'a', category: 'men', image: 'first', descriptionAr: 'unused' },
    { storeId: 'a', category: 'women', image: 'dress' },
    { storeId: 'b', category: 'men', image: 'second' },
    { storeId: 'a', category: 'men', image: 'third' },
  ])));
  assert.deepEqual(inventory.men.a, { count: 2, image: 'first' });
  assert.deepEqual(directoryResults(stores, 'men', inventory), [
    { id: 'a', image: 'first', products: 2 }, { id: 'b', image: 'second', products: 1 },
  ]);
  assert.deepEqual(directoryResults(stores, 'women', inventory), [{ id: 'a', image: 'dress', products: 1 }]);
  assert.deepEqual(directoryResults(stores, 'kids', inventory), []);
  assert.equal(directoryResults(stores, 'all', inventory), stores);
  assert.equal(stores[0].image, 'all-a');
});

test('a missing cover never borrows a product from an unrelated category', () => {
  const inventory = directoryInventory([
    { storeId: 'a', category: 'kids' },
    { storeId: 'a', category: 'kids', image: 'kids' },
    { storeId: 'b', category: 'kids' },
  ]);
  const visible = directoryResults([{ id: 'a' }, { id: 'b', image: 'women' }], 'kids', inventory);
  assert.deepEqual(visible.map(item => item.image), ['kids', '/images/store-placeholder.svg']);
});
