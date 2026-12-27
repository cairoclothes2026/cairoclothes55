import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(id, context, next) {
    const local = /\/lib\/(category-filters|discovery-filter)\.ts$/.test(context.parentURL ?? '');
    return next(local && id.startsWith('./') ? id + '.ts' : id, context);
  },
});
const { categoryPath, categoryResults, readCategoryQuery } = await import('../lib/category-filters.ts');
hooks.deregister();

const areas = [{ id: 'nasr' }, { id: 'maadi' }, { id: 'unused' }];
const shirt = { price: 199, discountPercent: 35, available: true, sizes: ['XL', '٤٢'], areaId: 'nasr' };
const pieces = [
  { ...shirt, id: 'a' }, { ...shirt, id: 'b', available: false },
  { ...shirt, id: 'c', areaId: 'maadi' }, { ...shirt, id: 'd', sizes: ['L'] },
  { ...shirt, id: 'e', discountPercent: 0 }, { ...shirt, id: 'f', sizes: ['مقاس واحد'], price: 20_000 },
];

test('category filters share descending sizes and accept one larger-than-4XL group', () => {
  const data = ['M', '3XL', '4XL', '5XL', '5XL+', '7XL', 'S'].map((size, id) => ({
    ...shirt, id, sizes: [size], price: 2501, discountPercent: 50,
  }));
  const result = categoryResults(data, areas, { size: '5XL+', max: '1,250.50' });
  assert.deepEqual(result.sizes, ['5XL+', '4XL', '3XL', 'M', 'S']);
  assert.deepEqual(result.visible.map(p => p.id), [3, 4, 5]);
  assert.equal(categoryResults(data, areas, { size: '5XL+', max: '1,250.49' }).total, 0);
  assert.equal(categoryPath('men', 1, result.filters), '/men?size=5XL%2B&max=1250.5');
});

test('a department applies all filters to the discounted price, including the exact last piastre', () => {
  const query = { area: 'nasr', size: 'xl', max: '١٢٩٫٣٥', available: '1' };
  const result = categoryResults(pieces, areas, query);
  assert.deepEqual(result.visible.map(p => p.id), ['a']);
  assert.equal(result.filters.size, 'XL');
  assert.equal(categoryResults(pieces, areas, { ...query, max: '129.34' }).total, 0);
  assert.equal(categoryResults(pieces, areas, { ...query, size: '42' }).total, 1);
  assert.equal(categoryResults(pieces, areas, { ...query, size: '۴۲' }).total, 1);
  assert.equal(categoryResults(pieces, areas, { size: 'مَقاس واحد', max: '١٣٬٠٠٠' }).total, 1);
  assert.deepEqual(result.districts.map(a => a.id), ['nasr', 'maadi']);
  assert.ok(result.sizes.includes('مقاس واحد'));
});

test('zero, unlimited and invalid filters are different, and stale links do not show unrelated results', () => {
  assert.equal(categoryResults(pieces, areas, { max: '٠' }).total, 0);
  assert.equal(categoryResults(pieces, areas, { max: '', area: '', size: '' }).total, pieces.length);
  assert.equal(categoryResults(pieces, areas, {}).active, false);
  for (const query of [{ max: '-25' }, { max: '9e5' }, { max: '1,2' }, { max: '1.001' },
    { area: 'unused' }, { size: ['XL', 'L'] }, { available: 'yes' }, { size: 'missing' }]) {
    const result = categoryResults(pieces, areas, query);
    assert.ok(result.error);
    assert.equal(result.total, 0);
  }
  assert.equal(readCategoryQuery({ page: '٢' }).page, 2);
  for (const page of ['0', '-1', '2.1', '1e4', ['3', '1']]) assert.equal(readCategoryQuery({ page }).page, 0);
});

test('filtering precedes pagination and retains all criteria in previous and next URLs', () => {
  const size = 'مقاس + ٢ & L';
  const list = Array.from({ length: 51 }, (_, id) => ({ ...shirt, id, sizes: id % 2 ? ['M'] : [size] }));
  const first = categoryResults(list, areas, { size, available: '1', max: '١٩٩', area: 'nasr' });
  assert.equal(first.visible.length, 24);
  assert.equal(first.total, 26);
  assert.equal(first.pages, 2);
  const url = new URL(categoryPath('kids', 2, first.filters), 'https://example.test');
  assert.equal(url.pathname, '/kids');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['area', 'available', 'max', 'page', 'size']);
  const second = categoryResults(list, areas, Object.fromEntries(url.searchParams));
  assert.deepEqual(second.visible.map(p => p.id), [48, 50]);
  assert.deepEqual(second.filters, first.filters);
  assert.ok(!categoryPath('kids', 1, second.filters).includes('page='));
  assert.equal(categoryPath('women', 1), '/women');
  assert.equal(categoryPath('men', 2), '/men?page=2');
  assert.equal(categoryPath('men', 2, { maxPrice: 0 }), '/men?max=0&page=2');
});
