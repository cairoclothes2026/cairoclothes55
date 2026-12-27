import assert from 'node:assert/strict';
import test from 'node:test';
import { compressProductImage, productImageExtension, productImageMaxBytes } from '../lib/product-image.ts';

const MiB = 1024 * 1024;
const photo = size => new File([new Uint8Array(size)], 'item.jpg', { type: 'image/jpeg' });
const original = photo(8 * MiB);

// Keep the browser codecs deterministic, including WebP results too large to upload.
function mockEncoder(t, encodedSize) {
  const previous = { document: globalThis.document, createImageBitmap: globalThis.createImageBitmap };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const encoded = encodedSize ? new Blob([new Uint8Array(encodedSize)], { type: 'image/webp' }) : null;
  const decode = t.mock.fn(async () => ({ width: 3000, height: 2000, close() {} }));
  const toBlob = t.mock.fn(callback => callback(encoded));
  globalThis.createImageBitmap = decode;
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob }) };
  return { decode, toBlob };
}

test('an 8 MiB photo can be compressed but cannot be uploaded unchanged', async t => {
  const { decode } = mockEncoder(t, 300 * 1024);
  assert.equal(productImageExtension(original), null);
  const upload = await compressProductImage(original);
  assert.equal(decode.mock.calls[0].arguments[0], original);
  assert.equal(productImageExtension(upload), 'webp');
  assert.equal(upload.size, 300 * 1024);
});

test('reject the smallest compressed result if it still exceeds 5 MiB', async t => {
  const { toBlob } = mockEncoder(t, 5 * MiB + 1);
  await assert.rejects(compressProductImage(original), /invalid_image/);
  assert.equal(toBlob.mock.callCount(), 4);
});

test('a failed encoder cannot return an oversized original for upload', async t => {
  const { toBlob } = mockEncoder(t, null);
  await assert.rejects(compressProductImage(original), /invalid_image/);
  assert.equal(toBlob.mock.callCount(), 1);
});

test('accept the exact 20 MiB source and 5 MiB upload limits, stop larger sources before decoding', async t => {
  const { decode } = mockEncoder(t, 5 * MiB);
  assert.equal(productImageMaxBytes, 5 * MiB);
  assert.equal((await compressProductImage(photo(20 * MiB))).size, 5 * MiB);
  await assert.rejects(compressProductImage(photo(20 * MiB + 1)), /invalid_image/);
  assert.equal(decode.mock.callCount(), 1);
});

function mockWorker(t, replies) {
  const prior = { Worker: globalThis.Worker, OffscreenCanvas: globalThis.OffscreenCanvas };
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const messages = [];
  let active = 0;
  globalThis.OffscreenCanvas = class { convertToBlob() {} };
  globalThis.Worker = class {
    constructor(url) { this.url = url; }
    postMessage(message) {
      messages.push({url: this.url, active: ++active, ...message});
      queueMicrotask(() => this.onmessage({data: replies.shift()}));
    }
    terminate() { active--; }
  };
  return messages;
}

test('worker compression checks output before upload, queues one decode at a time, and recovers from failure', async t => {
  const {decode} = mockEncoder(t, null);
  const webp = size => new Blob([new Uint8Array(size)], { type: 'image/webp' });
  const messages = mockWorker(t, [webp(5 * MiB + 1), webp(5 * MiB), null, webp(300000)]);
  const jobs = await Promise.allSettled(Array.from({length: 5}, () => compressProductImage(original)));
  assert.deepEqual(jobs.map(job => job.reason?.message ?? job.value.size),
    ['invalid_image', 5 * MiB, 'invalid_image', 300000, 'image_queue_full']);
  assert.equal(decode.mock.callCount(), 0);
  assert.equal(messages.length, 4);
  for (const message of messages) {
    assert.deepEqual(message, { url: '/product-photo-worker.js', active: 1, file: original,
      dimension: 1400, target: 350 * 1024, qualities: [0.82, 0.72, 0.62, 0.52] });
  }
});

test('unsupported worker codecs fall back to the guarded HTML encoder', async t => {
  const { decode } = mockEncoder(t, 300000);
  const messages = mockWorker(t, [undefined]);
  const upload = await compressProductImage(original);
  assert.equal(messages.length, 1);
  assert.equal(decode.mock.callCount(), 1);
  assert.equal(upload.name, 'item.webp');
  assert.equal(upload.size, 300000);
});
