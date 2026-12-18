import assert from 'node:assert/strict';
import test from 'node:test';
import { countListingImages, replacePrimaryImage, storeImageLimit } from '../lib/store-image-quota.ts';

test('all gallery entries count even when listings are unavailable', () => {
  const rows = [{ images: null }, { images: [] }, { images: ['a', 'b'], available: false }];
  assert.equal(countListingImages(rows), 2);
  assert.equal(countListingImages([]), 0);
  const full = Array.from({ length: 4 }, () => ({ images: ['1', '2', '3', '4', '5'] }));
  assert.equal(storeImageLimit, 20);
  assert.equal(countListingImages(full), storeImageLimit);
  assert.equal(countListingImages([...full, { images: ['x'] }]), 21);
});

test('replacing a cover preserves secondary images without mutating the draft', () => {
  const before = Object.freeze(['cover', 'back', 'detail']);
  assert.deepEqual(replacePrimaryImage(before, 'new'), ['new', 'back', 'detail']);
  assert.deepEqual(replacePrimaryImage([], 'cover'), ['cover']);
});
