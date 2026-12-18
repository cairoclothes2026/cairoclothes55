import type { Area, Product, Store } from './catalog';
import { filterProducts, type ProductFilters } from './discovery-filter';
import { normalize, type PriceOrder } from './discovery-state';
import { attributeKeys, matchesAttributes, options, type Attributes } from './garment-attributes';
import { salePrice } from './number-format';

type Category = Product['category'];
export const CATEGORY_IDS: Category[] = ['men', 'women', 'kids'];
export const CATEGORY_LABEL: Record<Category, { ar: string; en: string }> = {
  women: { ar: 'نساء', en: 'Women' },
  men: { ar: 'رجال', en: 'Men' },
  kids: { ar: 'أطفال', en: 'Kids' },
};

type DiscoveryFilters = ProductFilters & {
  category: Category | null;
  attributes: Attributes;
  query: string;
  order: PriceOrder;
  nearby: ReadonlySet<string> | null;
};

type Lookup = {
  stores: ReadonlyMap<string, Store>;
  areas: ReadonlyMap<string, Area>;
};

function searchableText(product: Product, store: Store, area?: Area) {
  const label = CATEGORY_LABEL[product.category];
  const parts = [product.ar, product.en, ...product.sizes, store.ar, store.en, area?.ar, area?.en, label.ar, label.en];
  // Merchant attributes are stored in English. Index the visible Arabic labels as well.
  for (const key of attributeKeys) {
    const values = key === 'color' ? product.colors ?? [] : [product[key]];
    for (const value of values) {
      if (value) parts.push(value, options[key][value]);
    }
  }
  return normalize(parts.join(' '));
}

export function catalogSizes(products: readonly Product[]) {
  const unique = new Map<string, string>();
  for (const product of products) {
    for (const value of product.sizes) {
      const size = normalize(value);
      if (size && !unique.has(size)) unique.set(size, value.trim());
    }
  }
  return [...unique.values()].sort((a, b) => normalize(a).localeCompare(normalize(b), 'en', { numeric: true }));
}

// Accept only catalog data and the already submitted query. Sorting, filtering
// and receiving another page must not run the weekly search operation again.
export function searchCatalog(products: readonly Product[], lookup: Lookup, filters: DiscoveryFilters) {
  const { category, size, attributes, onlyAvailable, maxPrice, nearby, query, order } = filters;
  const area = nearby ? 'all' : filters.area ?? 'all';
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const byAttribute = attributeKeys.some(key => attributes[key]);
  const base = filterProducts(products, { area, size, maxPrice, onlyAvailable });
  const visible: Product[] = [];
  const matchingCounts = new Map<string, number>();
  for (const product of base) {
    if (category && product.category !== category) continue;
    if (nearby && !nearby.has(product.storeId)) continue;
    const store = lookup.stores.get(product.storeId);
    if (!store || (byAttribute && !matchesAttributes(product, attributes))) continue;
    if (words.length) {
      const text = searchableText(product, store, lookup.areas.get(product.areaId));
      // A query for "men" must not match the suffix of "women".
      if (!words.every(word => word === 'men' ? /\bmen\b/.test(text) : text.includes(word))) continue;
    }
    visible.push(product);
    matchingCounts.set(product.storeId, (matchingCounts.get(product.storeId) ?? 0) + 1);
  }

  return {
    visible,
    matchingCounts,
    hasActiveFilters: Boolean(category || size || maxPrice !== undefined || onlyAvailable || byAttribute ||
      words.length || nearby || area !== 'all' || order !== 'featured'),
    productFilterKey: JSON.stringify([area, ...attributeKeys.map(key => attributes[key]), category,
      maxPrice, onlyAvailable, query, size, Boolean(nearby), order]),
  };
}

export function orderProducts(products: readonly Product[], stores: readonly Store[], columns: number, order: PriceOrder) {
  if (order !== 'featured') {
    const direction = order === 'ascending' ? 1 : -1;
    // A stable sort preserves the catalog cursor order when the final prices tie.
    return [...products].sort((a, b) => direction *
      (salePrice(a.price, a.discountPercent) - salePrice(b.price, b.discountPercent)));
  }
  const featured = ['star-trend-50a401bb', 'lotus-flower-0935b5e1'].map(slug => stores.find(store => store.slug === slug)?.id);
  const groups: Product[][] = [[], []];
  const other: Product[] = [];
  const kids: Product[] = [];
  for (const product of products) {
    const index = featured.indexOf(product.storeId);
    if (product.category === 'kids') kids.push(product);
    else if (index >= 0) groups[index].push(product);
    else other.push(product);
  }
  const rows: Product[][] = [];
  const width = Math.max(1, columns);
  for (let offset = 0; offset < Math.max(groups[0].length, groups[1].length); offset += width) {
    for (const group of groups) {
      if (offset < group.length) rows.push(group.slice(offset, offset + width));
    }
  }
  rows.push(other, kids);
  return rows.flat();
}
