import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogImageUrl, IMAGE_FALLBACK } from '../lib/catalog-image-url.ts';
import { compressProductImage, productImageMaxBytes } from '../lib/product-image.ts';

test('catalog sources stay local or use an approved image provider', () => {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origin = 'https://catalog.example.com';
  process.env.NEXT_PUBLIC_SUPABASE_URL = origin;
  try {
    const product = origin + '/storage/v1/object/public/product-images/a/dress.webp';
    for (const source of [product, '/images/store-placeholder.svg', '/images/category-men.webp']) {
      assert.equal(catalogImageUrl(source, 800), source);
    }
    const demo = 'photo-1483985988355-763728e1935b';
    assert.equal(catalogImageUrl(demo, 700), `https://images.unsplash.com/${demo}?auto=format&fit=crop&w=700&q=85`);
    for (const invalid of [null, '', 'invalid entry', 'ftp://another.example.com/image.jpg',
      '/images/..', '/images/nested/wrong.png', '//another.example.com/p.jpg',
      'https://user@images.unsplash.com/image', product.replace('product-images', 'other'),
      product.replace('catalog.example.com', 'other.example.com')]) {
      assert.equal(catalogImageUrl(invalid, 800), IMAGE_FALLBACK);
    }
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
  }
});

function mockPhoto(t, responses) {
  const original = { document: globalThis.document, createImageBitmap: globalThis.createImageBitmap };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const state = { closed: false, qualities: [] };
  const context = {
    drawImage(bitmap, x, y, w, h) {
      assert.equal(state.closed, false);
      assert.deepEqual([x, y, w, h], [0, 0, 1050, 1400]);
      assert.equal(context.imageSmoothingQuality, 'high');
    },
  };
  const canvas = {
    getContext: () => context,
    toBlob(callback, type, quality) {
      assert.equal(state.closed, true);
      assert.equal(type, 'image/webp');
      state.qualities.push(quality);
      callback(responses.shift());
    },
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.createImageBitmap = async () => ({ width: 3000, height: 4000, close() { state.closed = true; } });
  return { state, canvas };
}

const webp = size => new Blob([new Uint8Array(size)], { type: 'image/webp' });
const original = new File([new Uint8Array(980000)], 'jacket.jpg', { type: 'image/jpeg', lastModified: 1234 });

test('release the camera bitmap before encoding and stop at the first acceptable size', async t => {
  const { state, canvas } = mockPhoto(t, [webp(450000), webp(310000)]);
  const result = await compressProductImage(original);
  assert.deepEqual(state.qualities, [0.82, 0.72]);
  assert.deepEqual([result.name, result.type, result.lastModified, result.size], ['jacket.webp', 'image/webp', 1234, 310000]);
  assert.equal(canvas.width + canvas.height, 0);
});

test('retain the smallest valid result even when the browser stops encoding', async t => {
  mockPhoto(t, [webp(650000), webp(390000), webp(410000), null]);
  assert.equal((await compressProductImage(original)).size, 390000);
});

test('never replace an upload with a larger or empty file', async t => {
  mockPhoto(t, [webp(990000), webp(0)]);
  assert.equal(await compressProductImage(original), original);
});

test('reject invalid file types and excessive file sizes before decoding', async () => {
  await assert.rejects(compressProductImage(new File(['x'], 'x.txt', { type: 'text/plain' })), /invalid_image/);
  await assert.rejects(compressProductImage(new File([new Uint8Array(productImageMaxBytes + 1)], 'x.jpg', { type: 'image/jpeg' })), /invalid_image/);
});
