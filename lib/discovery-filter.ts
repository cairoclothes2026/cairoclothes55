import type { Product } from './catalog';
import { normalize } from './discovery-state';
import { salePrice } from './number-format';

export type ProductFilters = {
  area?: string;
  size?: string;
  maxPrice?: number;
  onlyAvailable?: boolean;
};

// A department can supply an explicit ceiling of any size. Only the home
// slider translates its top position into an unbounded price.
export function filterProducts(products: readonly Product[], filters: ProductFilters): Product[] {
  const { area, maxPrice, onlyAvailable } = filters;
  const size = normalize(filters.size ?? '');
  return products.filter(product => {
    if (area && area !== 'all' && product.areaId !== area) return false;
    if (onlyAvailable && !product.available) return false;
    if (maxPrice !== undefined && salePrice(product.price, product.discountPercent) > maxPrice) return false;
    return !size || product.sizes.some(value => normalize(value) === size);
  });
}
