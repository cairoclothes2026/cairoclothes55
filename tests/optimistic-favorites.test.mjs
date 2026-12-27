import test from 'node:test';
import assert from 'node:assert/strict';
import { applySaved, createSaveQueue } from '../lib/saved-pieces-state.ts';
import { sharePublicRead } from '../lib/catalog-pending.ts';

test('concurrent optimistic changes roll back only a failed operation', () => {
  const initial = [{ product_id: 'a', product: { name: 'jacket' } }];
  const remove = { productId: 'a', save: false };
  const add = { productId: 'b', save: true };
  const project = (rows, change) => applySaved(rows, change, { product_id: change.productId, product: null });
  assert.deepEqual([remove, add].reduce(project, initial).map(p => p.product_id), ['b']);
  const confirmed = project(initial, add);
  assert.equal(project(confirmed, add), confirmed);
  assert.deepEqual(confirmed.map(p => p.product_id), ['b', 'a']);
  assert.equal(confirmed[1].product.name, 'jacket');
});

test('one in-flight operation per account and product, and account re-entry waits for pending writes', async () => {
  const queue = createSaveQueue();
  const first = Promise.withResolvers();
  const delayed = queue.start('A', 'p', () => first.promise);
  assert.equal(queue.start('A', 'p', () => assert.fail()), null);
  let resumed = false;
  const barrier = queue.wait('A').then(() => { resumed = true; });
  await queue.start('A', 'q', async () => {});
  await queue.start('B', 'p', async () => {});
  assert.equal(resumed, false);
  first.reject(new Error('offline'));
  await assert.rejects(delayed, /offline/);
  await barrier;
  assert.equal(resumed, true);
  assert.equal(await queue.start('A', 'p', async () => 'retried'), 'retried');
});

test('public pages only share identical filters and cursors during an overlapping read', async () => {
  const signal = new AbortController().signal;
  let reads = 0;
  const fetch = async () => ++reads;
  assert.deepEqual(await Promise.all(['page:all-1','page:all-1','page:men-1','page:men-2']
    .map(key => sharePublicRead(key, signal, fetch))), [1,1,2,3]);
  assert.equal(await sharePublicRead('page:all-1',signal, fetch), 4);
});
