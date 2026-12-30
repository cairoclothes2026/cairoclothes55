import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initialPreview } from '../lib/online-preview.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    const local = /\/lib\/online-(merchant|orders)\.ts$/.test(context.parentURL) && id.startsWith('./');
    return next(local ? id + '.ts' : id, context);
  },
});
const { approvedShop } = await import('../lib/online-merchant.ts');
const { reviewOrder } = await import('../lib/online-orders.ts');
hooks.deregister();

const store = { id: 'fixture', slug: 'sample-shop', ar: 'متجر', en: 'Store', areaId: 'district', whatsapp: '01000000000' };
const item = { id: 'shirt', storeId: store.id, ar: 'قميص', en: 'Shirt & tie', price: 1100, discountPercent: 10, available: true, sizes: ['M', 'L'] };
const catalog = {
  source: 'database', stores: [store], areas: [{ id: 'district' }],
  products: [item, { ...item, id: 'coat', ar: 'معطف', en: 'Coat', price: 600 },
    { ...item, id: 'foreign', storeId: 'other' }, { ...item, id: 'sold', available: false },
    { ...item, id: 'unsized', sizes: [''] }, { ...item, id: 'invalid', price: -1 }],
};
const enrollment = { slug: store.slug, contactDigest: createHash('sha256').update('fixture:201000000000').digest('hex') };
const first = { id: item.id, quantity: 2, size: 'M' };

test('orders require manual enrollment, a matching live store and unchanged public WhatsApp number', async () => {
  assert.equal(await approvedShop(null, catalog), null);
  assert.equal(await approvedShop(enrollment, null), null);
  assert.equal(await approvedShop(enrollment, initialPreview), null);
  assert.equal(await approvedShop(enrollment, { ...catalog, source: 'demo' }), null);
  for (const patch of [{ id: 'other' }, { slug: 'other' }, { whatsapp: '+201000000001' },
    { whatsapp: null, phone: store.whatsapp }, { areaId: 'unknown' }]) {
    assert.equal(await approvedShop(enrollment, { ...catalog, stores: [{ ...store, ...patch }] }), null);
  }
  const shop = await approvedShop(enrollment, catalog);
  assert.deepEqual(shop.items.map(i => i.id), ['shirt', 'coat']);
  assert.equal(await approvedShop(enrollment, { ...catalog, products: [] }), null);
});

test('order review uses published discounts, available sizes and quantity for each line in both languages', async () => {
  const shop = await approvedShop(enrollment, catalog);
  const cart = [{ ...first, price: 0, phone: '+9999999999' }, { id: 'coat', size: 'L', quantity: 1 }];
  for (const locale of ['ar', 'en']) {
    const draft = reviewOrder(shop, cart, locale);
    const url = new URL(draft.href);
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.pathname, '/201000000000');
    assert.equal(url.searchParams.get('text'), draft.message);
    assert.match(draft.message, /M · × 2 · 1,980/);
    assert.match(draft.message, /L · × 1 · 540/);
    assert.match(draft.message, locale === 'ar' ? /قميص/ : /Shirt & tie/);
    assert.match(draft.amount, /2,520/);
    assert.doesNotMatch(draft.message, /9999999999/);
  }
});

test('invalid lines fail closed and a second size of a valid product is allowed', async () => {
  const shop = await approvedShop(enrollment, catalog);
  for (const rows of [[], [first, first], [{ ...first, id: 'foreign' }], [{ ...first, id: 'sold' }],
    [{ ...first, size: 'XXL' }], ...[0, -1, 11, NaN, 1.1].map(quantity => [{ ...first, quantity }])]) {
    assert.equal(reviewOrder(shop, rows, 'en'), null);
  }
  assert.ok(reviewOrder(shop, [first, { ...first, size: 'L' }], 'ar'));
  const ui = readFileSync('components/OnlineStoresOrder.tsx', 'utf8');
  assert.match(ui, /reviewing \? <>[\s\S]*href=\{draft.href\}/);
  assert.doesNotMatch(ui, /window\.open|location\.assign|fetch\(|sessionStorage|localStorage/);
});

test('store cards retain the address in both mobile grids without an alternate area-only branch', () => {
  const css = readFileSync('components/store-directory-area.css', 'utf8');
  const address = readFileSync('components/StoreAddress.tsx', 'utf8');
  assert.match(address, /title=\{address\}>\{address\}/);
  assert.match(css, /\.cc-store-tiles \.cc-full-address\s*\{[^}]*-webkit-line-clamp: 2/);
  assert.match(css, /\.cc-store-tiles \.cc-full-address\s*\{[^}]*text-align: start/);
  assert.doesNotMatch(css, /cc-compact-area|\.cc-full-address[^}]*display:\s*none/);
  for (const file of ['StoreDirectory', 'OnlineStoresPreview']) {
    assert.match(readFileSync('components/' + file + '.tsx', 'utf8'), /<StoreAddress /);
  }
});
