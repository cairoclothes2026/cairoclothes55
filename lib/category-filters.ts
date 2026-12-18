import type { Area, Product } from './catalog';
import { filterProducts, type ProductFilters } from './discovery-filter';
import { normalize } from './discovery-state';

type Category = Product['category'];
type QueryValue = string | string[] | undefined;
export type CategoryQuery = Partial<Record<'page' | 'area' | 'size' | 'max' | 'available', QueryValue>>;
export const CATEGORY_PAGE_SIZE = 24;

function field(value: QueryValue, limit: number) {
  if (value === undefined) return '';
  return typeof value === 'string' && value.length <= limit ? value.trim() : null;
}

function digits(input: string) {
  return input.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}

// Reject invalid budgets explicitly. In particular, never silently turn a typo
// into an unrestricted search, or an empty input into a zero-pound maximum.
function budget(input: string | null) {
  if (input === '') return undefined;
  if (input === null) return null;
  const amount = digits(input).replace(/٫/g, '.').replace(/٬/g, ',');
  if (!/^(?:\d{1,8}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,2})?$/.test(amount)) return null;
  const value = Number(amount.replace(/,/g, ''));
  return value <= 99_999_999.99 ? value : null;
}

export function readCategoryQuery(query: CategoryQuery) {
  const rawPage = digits(field(query.page, 8) ?? '');
  const page = query.page === undefined ? 1 : /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : 0;
  const area = field(query.area, 100);
  const size = field(query.size, 64);
  const max = field(query.max, 16);
  const maxPrice = budget(max);
  const stock = field(query.available, 1);
  const invalid = area === null || size === null || (stock !== '' && stock !== '1' && stock !== '0');
  const filters: ProductFilters = {
    area: area && area !== 'all' ? area : undefined,
    size: size || undefined,
    maxPrice: maxPrice ?? undefined,
    onlyAvailable: stock === '1',
  };
  const active = !!(filters.area || filters.size || filters.maxPrice !== undefined || filters.onlyAvailable);
  const error = maxPrice === null ? 'price' : invalid ? 'filters' : null;
  return { page, filters, active, error, max: max ?? '' };
}

export function categoryPath(category: Category, page: number, filters: ProductFilters = {}): `/${string}` {
  const params = new URLSearchParams();
  if (filters.area) params.set('area', filters.area);
  if (filters.size) params.set('size', filters.size);
  if (filters.maxPrice !== undefined) params.set('max', String(filters.maxPrice));
  if (filters.onlyAvailable) params.set('available', '1');
  if (page > 1) params.set('page', String(page));
  return params.size ? `/${category}?${params}` : `/${category}`;
}

export function categoryResults(products: Product[], areas: Area[], query: CategoryQuery) {
  const parsed = readCategoryQuery(query);
  const { filters, page } = parsed;
  // Options always use the whole category, even on a later page or with no matches.
  const areaIds = new Set(products.map(p => p.areaId));
  const districts = areas.filter(a => areaIds.has(a.id));
  const sizes = new Map<string, string>();
  for (const product of products) {
    for (const size of product.sizes) {
      const key = normalize(digits(size));
      if (key && !sizes.has(key)) sizes.set(key, size.trim());
    }
  }
  const chosenSize = filters.size ? sizes.get(normalize(digits(filters.size))) : undefined;
  const stale = (filters.area && !districts.some(a => a.id === filters.area)) || (filters.size && !chosenSize);
  const error = parsed.error ?? (stale ? 'stale' : null);
  const applied = { ...filters, size: chosenSize };
  const matches = error ? [] : parsed.active ? filterProducts(products, applied) : products;
  const start = (page - 1) * CATEGORY_PAGE_SIZE;
  return {
    page, filters: applied, active: parsed.active, error, max: parsed.max,
    sizes: [...sizes.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    districts, total: matches.length, pages: Math.ceil(matches.length / CATEGORY_PAGE_SIZE),
    visible: matches.slice(start, start + CATEGORY_PAGE_SIZE),
  };
}
