import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { watchGridImage } from '../lib/grid-image-observer.ts';

const read = path => readFileSync(path, 'utf8');

test('local text faces swap in and only Arabic routes preload the Arabic font', () => {
  const css = read('app/globals.css') + read('components/home/home.css');
  for (const [face] of css.matchAll(/@font-face\s*\{[^}]+\}/g)) assert.match(face, /font-display:\s*swap/);
  const layout = read('app/[locale]/layout.tsx');
  assert.match(layout, /locale === 'ar' && \(\s*<link rel="preload" href="\/fonts\/Alyamama-Regular\.woff2"/);
  assert.match(read('app/(default)/layout.tsx'), /rel="preload" href="\/fonts\/Alyamama-Regular\.woff2"/);
});

test('only the leading card is promoted on category and shop grids', () => {
  for (const file of ['CategoryProductCard', 'StoreDirectory']) {
    const component = read('components/' + file + '.tsx');
    assert.match(component, /priority=\{position === 0\}/);
    assert.match(component, /nearViewport=\{position >= 6\}/);
  }
  const catalog = read('components/CatalogImage.tsx');
  assert.match(catalog, /loading=\{priority \? 'eager' : loading\}/);
  assert.match(catalog, /fetchPriority=\{priority \? 'high' : undefined\}/);
  const area = read('app/[locale]/locations/[slug]/page.tsx');
  assert.match(area, /priority=\{stores.length === 0 && position === 0\}/);
  const online = read('components/OnlineStoresPreview.tsx');
  assert.match(online, /fetchPriority=\{position === firstStoreWithImage \? 'high' : undefined\}/);
  assert.match(online, /fetchPriority=\{position === 0 \? 'high' : undefined\}/);
});

function setObserver(t, observer) {
  const previous = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = observer;
  t.after(() => {
    if (previous === undefined) delete globalThis.IntersectionObserver;
    else globalThis.IntersectionObserver = previous;
  });
}

test('offscreen images share an observer and release it on visibility or unmount', t => {
  const observers = [];
  setObserver(t, class {
    targets = new Set();
    constructor(callback, options) {
      assert.equal(options.rootMargin, '360px 0px');
      this.emit = entries => callback(entries, this);
      observers.push(this);
    }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.disconnected = true; }
  });
  const images = Array.from({ length: 100 }, () => ({}));
  const revealed = [];
  const release = images.map((target, i) => watchGridImage(target, () => revealed.push(i)));
  assert.equal(observers.length, 1);
  const [io] = observers;
  assert.equal(io.targets.size, 100);
  release[2]();
  const entries = images.slice(0, 4).map((target, i) => ({ target, isIntersecting: i !== 1 }));
  io.emit(entries);
  io.emit(entries);
  assert.deepEqual(revealed, [0, 3]);
  assert.equal(io.targets.size, 97);
  for (const stop of release) stop();
  assert.equal(io.targets.size, 0);
  assert.equal(io.disconnected, true);
  const stop = watchGridImage(images[0], () => revealed.push(100));
  io.emit(entries);
  assert.deepEqual(revealed, [0, 3]);
  observers[1].emit(entries);
  assert.deepEqual(revealed, [0, 3, 100]);
  stop();
  assert.equal(observers[1].disconnected, true);
});

test('without IntersectionObserver the fallback still loads unless unmounted', async t => {
  setObserver(t, undefined);
  let loaded = 0;
  const stop = watchGridImage({}, () => loaded++);
  stop();
  await new Promise(resolve => watchGridImage({}, () => { loaded++; resolve(); }));
  assert.equal(loaded, 1);
});
