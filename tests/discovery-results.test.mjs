import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseReturnState } from '../lib/discovery-state.ts';
import { emptyAttributes } from '../lib/garment-attributes.ts';
import { areas, products, stores } from '../lib/catalog.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    const local = context.parentURL?.match(/\/lib\/discovery-(?:results|filter)\.ts$/) && id.startsWith('./');
    return next(local ? id + '.ts' : id, context);
  },
});
const { searchCatalog, orderProducts, catalogSizes } = await import('../lib/discovery-results.ts');
const { filterProducts } = await import('../lib/discovery-filter.ts');
hooks.deregister();

const index = list => new Map(list.map(item => [item.id, item]));
const ids = list => list.map(p => p.id);
const lookup = {
  stores: index([
    { id: 'a', slug: 'star-trend-50a401bb', ar: 'القطن', en: 'Style' },
    { id: 'b', slug: 'lotus-flower-0935b5e1', ar: 'ليلى', en: 'Laila' },
  ]),
  areas: index([{ id: 'north', ar: 'مدينة نصر', en: 'Nasr City' }, { id: 'south', ar: 'المعادي', en: 'Maadi' }]),
};
const base = { category: null, order: 'featured', query: '', nearby: null, attributes: emptyAttributes };
const piece = {
  id: '1', en: 'Summer shirt', ar: 'قميص صيفي', category: 'men', price: 199, discountPercent: 35,
  available: true, storeId: 'a', areaId: 'north', sizes: ['XL', '42'], colors: ['Blue', 'Black'],
  piece_type: 'Shirt', fabric: 'Cotton', pattern: 'Solid',
};
const items = [
  piece,
  { ...piece, id: '2', en: 'Blouse', ar: 'بلوزة', category: 'women', piece_type: 'Blouse',
    storeId: 'b', areaId: 'south', available: false, price: 150, discountPercent: 0, fabric: 'Linen', sizes: ['S'] },
  { ...piece, id: '3', category: 'kids', price: 129.35, discountPercent: 0, sizes: ['4Y'] },
];
const find = changes => searchCatalog(items, lookup, { ...base, ...changes });

test('the same discovery logic accepts the demo catalog, commercial data and an empty catalog', () => {
  for (const input of [
    { items: products, lookup: { areas: index(areas), stores: index(stores) } },
    { items, lookup },
    { items: [], lookup: { areas: new Map(), stores: new Map() } },
  ]) {
    const result = searchCatalog(input.items, input.lookup, base);
    assert.deepEqual(result.visible, input.items);
    assert.equal(result.hasActiveFilters, false);
    assert.equal([...result.matchingCounts.values()].reduce((sum, v) => sum + v, 0), input.items.length);
    assert.deepEqual(searchCatalog(input.items, input.lookup, { ...base, query: 'nothing-here-404' }).visible, []);
  }
  assert.deepEqual(searchCatalog([{ ...piece, storeId: 'missing' }], lookup, base).visible, []);
});

test('a section and the home page match sizes, exact final prices, store area and availability consistently', () => {
  const filters = { area: 'north', size: '٤٢', maxPrice: 129.35, onlyAvailable: true };
  assert.deepEqual(filterProducts(items, filters), [piece]);
  assert.deepEqual(find(filters).visible, [piece]);
  assert.deepEqual(filterProducts(items, { size: ' xl ' }), [piece]);
  assert.deepEqual(filterProducts(items, { size: '۴۲' }), [piece]);
  assert.deepEqual(find({ ...filters, maxPrice: 129.34 }).visible, []);
  assert.deepEqual(find({ area: 'south', onlyAvailable: true }).visible, []);
  assert.deepEqual(filterProducts(items, { maxPrice: 0 }), []);
  const premium = [{ ...piece, price: 23000, discountPercent: 0 }];
  assert.deepEqual(filterProducts(premium, {}), premium);
  assert.deepEqual(filterProducts(premium, { maxPrice: 21000 }), []);
});

test('Arabic and English terms include stored garment attributes, category, store, location and size', () => {
  assert.deepEqual(find({ query: 'قُطن أزرق سادة ٤٢ مدينة نصر' }).visible, [piece]);
  assert.deepEqual(ids(find({ query: 'كتان ليلي Maadi' }).visible), ['2']);
  assert.deepEqual(ids(find({ query: 'women' }).visible), ['2']);
  assert.deepEqual(find({ query: 'MEN' }).visible, [piece]);
  assert.deepEqual(find({ query: 'style cotton XL' }).visible, [piece]);
  assert.deepEqual(find({ query: 'Shirt', category: 'women' }).visible, []);
});

test('garment filters combine without losing the price, size or the explicitly selected fabric', () => {
  const attributes = { piece_type: 'Shirt', color: 'Black', pattern: 'Solid', fabric: 'Cotton' };
  const filters = { attributes, size: 'XL', maxPrice: 130 };
  assert.deepEqual(find(filters).visible, [piece]);
  assert.deepEqual(find({ ...filters, attributes: { ...attributes, fabric: 'Linen' } }).visible, []);
  assert.deepEqual(find({ ...filters, size: 'S' }).visible, []);
  assert.deepEqual(find({ ...filters, maxPrice: 129 }).visible, []);
  assert.deepEqual(find({ ...filters, category: 'kids' }).visible, []);
});

test('nearby results supersede a stored area, including when no stores are nearby', () => {
  const selection = find({ area: 'north', nearby: new Set(['b']) });
  assert.deepEqual(ids(selection.visible), ['2']);
  assert.equal(selection.matchingCounts.get('b'), 1);
  assert.deepEqual(find({ nearby: new Set() }).visible, []);
});

test('price sorting uses the displayed price, preserves ties, and never mutates source order', () => {
  const reversed = [...items].reverse();
  assert.deepEqual(ids(orderProducts(reversed, [], 3, 'ascending')), ['3', '1', '2']);
  assert.deepEqual(ids(orderProducts(reversed, [], 3, 'descending')), ['2', '3', '1']);
  assert.deepEqual(ids(reversed), ['3', '2', '1']);
  assert.notEqual(find(base).productFilterKey, find({ order: 'ascending' }).productFilterKey);
  assert.ok(find({ order: 'descending' }).hasActiveFilters);
});

test('the default ordering keeps the alternating featured rows and places kids last', () => {
  const rows = Array.from({ length: 4 }, (_, i) => ({ ...piece, id: 'a' + i }))
    .concat(Array.from({ length: 3 }, (_, i) => ({ ...piece, id: 'b' + i, storeId: 'b' })), items[2]);
  const list = [...lookup.stores.values()];
  assert.deepEqual(ids(orderProducts(rows, list, 2, 'featured')), ['a0', 'a1', 'b0', 'b1', 'a2', 'a3', 'b2', '3']);
  assert.deepEqual(ids(orderProducts(rows, list, 3, 'featured')), ['a0', 'a1', 'a2', 'b0', 'b1', 'b2', 'a3', '3']);
});

test('late pages can add a cheaper product, without duplicated size options or lost price order on return', () => {
  const data = Array.from({ length: 81 }, (_, i) => ({
    ...piece, id: 'p' + i, price: 400 - i, sizes: i === 80 ? ['XXL', '٤٢', 'xl'] : ['XL', '42'],
  }));
  const result = searchCatalog(data, lookup, { ...base, order: 'ascending' });
  assert.deepEqual(catalogSizes(data), ['XL', 'XXL', '42', '5XL+']);
  assert.equal(orderProducts(result.visible, [], 3, 'ascending')[0].id, 'p80');
  const state = { account: 'customer', category: 'men', price: '300', size: 'XL', attributes: emptyAttributes,
    available: true, term: 'قميص', offset: 170, limit: 40, order: 'ascending' };
  assert.deepEqual(parseReturnState(state, 'customer'), state);
  assert.equal(parseReturnState({ ...state, order: 'unsafe' }, 'customer'), null);
  assert.equal(parseReturnState(state, 'someone-else'), null);
});

test('garment and numeric sizes ascend with a single over-4XL choice at the end', () => {
  const data = ['4XL', '3XL', '2XL', 'XL', 'M', 'S', 'L', '10', '2', '٦XL', '5XL', '5XL+', 'XXXXXL', 'XXL']
    .map((size, id) => ({ ...piece, id, sizes: [size] }));
  assert.deepEqual(catalogSizes(data), ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '2', '10', '5XL+']);
  assert.deepEqual(catalogSizes([{ sizes: ['XS', '٤٠', 'XXS', '42', '٣٨', '40', 'S'] }]),
    ['XXS', 'XS', 'S', '٣٨', '٤٠', '42', '5XL+']);
  assert.deepEqual(ids(filterProducts(data, { size: '5XL+' })), [9, 10, 11, 12]);
  assert.deepEqual(ids(filterProducts(data, { size: '4XL' })), [0]);
  assert.deepEqual(ids(filterProducts(data, { size: '2XL' })), [2, 13]);
});

test('Back validates cursor ownership and restores at most two discovery pages', () => {
  const id = '20000000-0000-4000-8000-000000000001';
  const bookmark = { key: '{"area":"all"}', start: 1940, after: [2, 0, 2, '550.00', '-1899551011.159000', id] };
  const saved = { account: 'member', category: null, price: '', size: '', attributes: emptyAttributes,
    available: false, term: '', offset: -10, anchor: id, limit: 2000, bookmark };
  const restored = parseReturnState(saved, 'member');
  assert.equal(restored.limit, 40);
  assert.deepEqual(restored.bookmark, bookmark);
  assert.equal(parseReturnState(saved, 'other'), null);
  assert.equal(parseReturnState({ ...saved, bookmark: { ...bookmark, after: [0, 0] } }, 'member'), null);
});
