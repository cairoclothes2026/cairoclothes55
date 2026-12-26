import type { Product } from './catalog';
import { normalize } from './discovery-state';
import { salePrice } from './number-format';

export type ProductFilters = {
  area?: string;
  size?: string;
  maxPrice?: number;
  onlyAvailable?: boolean;
};

// The merchant picker stores one inclusive label; keep actual sizes on product cards.
const extended = '5XL+';
const descending = ['4xl', '3xl', '2xl', 'xl', 'l', 'm', 's', 'xs', 'xxs', 'xxxs'];

export function sizeKey(value: string) {
  const key = normalize(value);
  const large = /^(\d+|x+)\s*xl\+?$/.exec(key);
  if (!large) return key;
  const count = large[1].startsWith('x') ? large[1].length + 1 : Number(large[1]);
  if (count > 4) return extended;
  return count > 1 ? count + 'xl' : key;
}

export function catalogSizes(products: readonly Pick<Product, 'sizes'>[]) {
  const unique = new Map<string, string>();
  for (const product of products) {
    for (const value of product.sizes) {
      const key = sizeKey(value);
      if (key && key !== extended && !unique.has(key)) unique.set(key, value.trim());
    }
  }
  const rank = (key: string) => {
    const index = descending.indexOf(key);
    return index < 0 ? descending.length : index;
  };
  const ordered = [...unique.keys()].sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, 'en', { numeric: true }));
  return [extended, ...ordered.map(key => unique.get(key)!)];
}

// A department can supply an explicit ceiling of any size. Only the home
// slider translates its top position into an unbounded price.
export function filterProducts(products: readonly Product[], filters: ProductFilters): Product[] {
  const { area, maxPrice, onlyAvailable } = filters;
  const size = sizeKey(filters.size ?? '');
  return products.filter(product => {
    if (area && area !== 'all' && product.areaId !== area) return false;
    if (onlyAvailable && !product.available) return false;
    if (maxPrice !== undefined && salePrice(product.price, product.discountPercent) > maxPrice) return false;
    return !size || product.sizes.some(value => sizeKey(value) === size);
  });
}
