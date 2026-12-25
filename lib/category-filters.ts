import type { Area, Product } from './catalog';
import { catalogSizes, filterProducts, sizeKey, type ProductFilters } from './discovery-filter';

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

function facets(query: CategoryQuery, districts: Area[], sizes: string[]) {
  const parsed = readCategoryQuery(query);
  const { filters, page } = parsed;
  const wantedSize = sizeKey(filters.size ?? '');
  const chosenSize = sizes.find(size => sizeKey(size) === wantedSize);
  const stale = (filters.area && !districts.some(a => a.id === filters.area)) || (filters.size && !chosenSize);
  const error = parsed.error ?? (stale ? 'stale' : null);
  const applied = { ...filters, size: chosenSize };
  return { page, filters: applied, active: parsed.active, error, max: parsed.max, sizes, districts };
}

// The database already selected the requested page. Never page it a second time.
export function categoryPageResults(query: CategoryQuery, districts: Area[], rawSizes: string[], rows: Product[], matches: number) {
  const parsed = facets(query, districts, catalogSizes([{ sizes: rawSizes }]));
  const total = parsed.error ? 0 : matches;
  return { ...parsed, total, pages: Math.ceil(total / CATEGORY_PAGE_SIZE), visible: parsed.error ? [] : rows };
}

// The in-memory path is reserved for the development demo and local fixtures.
export function categoryResults(products: Product[], areas: Area[], query: CategoryQuery) {
  const areaIds = new Set(products.map(p => p.areaId));
  const parsed = facets(query, areas.filter(a => areaIds.has(a.id)), catalogSizes(products));
  const { page, filters, active, error } = parsed;
  const matches = error ? [] : active ? filterProducts(products, filters) : products;
  const start = (page - 1) * CATEGORY_PAGE_SIZE;
  return {
    ...parsed, total: matches.length, pages: Math.ceil(matches.length / CATEGORY_PAGE_SIZE),
    visible: matches.slice(start, start + CATEGORY_PAGE_SIZE),
  };
}
