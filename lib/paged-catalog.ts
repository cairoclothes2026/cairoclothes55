import { areas, products, stores, type CatalogData, type Product } from './catalog';
import { publicRead } from './catalog-server';
import { categoryPageResults, categoryResults, readCategoryQuery, type CategoryQuery } from './category-filters';
import { directoryInventory, directoryResults, type DirectoryCategory } from './directory-inventory';
import { sizeKey, type ProductFilters } from './discovery-filter';
import { initialGrid } from './initial-grid';
import { whatsappNumber, storeContactNumber } from './whatsapp';

export const STORE_PAGE_SIZE = 24;
export const LOCATION_PAGE_SIZE = 12;

type PageData = CatalogData & {
  totalStores: number; totalProducts: number; categoryTotal: number; sizes: string[];
};

type Request =
  | { kind: 'category'; category: Product['category']; page: number; filters: ProductFilters }
  | { kind: 'directory'; category: DirectoryCategory; storePage: number; area?: string }
  | { kind: 'location'; area: string; page: number; storePage: number };

function validPage(value: unknown): value is PageData {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<PageData>;
  return row.source === 'database' && Array.isArray(row.products) && row.products.length <= 24 &&
    Array.isArray(row.stores) && row.stores.length <= STORE_PAGE_SIZE && Array.isArray(row.areas) &&
    Array.isArray(row.sizes) && row.sizes.every((size) => typeof size === 'string') &&
    [row.totalStores, row.totalProducts, row.categoryTotal].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0);
}

// Keep the old demo entirely local. Never fall back to it on RPC failure.
function demoPage(req: Request): PageData {
  const empty = { source: 'demo' as const, areas, categoryTotal: 0, sizes: [] as string[] };
  if (req.kind === 'category') {
    const items = products.filter(p => p.category === req.category);
    return { ...empty, stores, products: items, totalStores: stores.length, totalProducts: items.length, categoryTotal: items.length };
  }
  const localStores = req.kind === 'directory' ? directoryResults(req.area ? stores.filter(s => s.areaId === req.area) : stores, req.category, directoryInventory(products))
    : stores.filter(s => s.areaId === req.area);
  const items = req.kind === 'location' ? products.filter(p => p.areaId === req.area) : [];
  const page = req.kind === 'location' ? req.page : 1;
  return {
    ...empty, totalStores: localStores.length, totalProducts: items.length,
    stores: localStores.slice((req.storePage - 1) * STORE_PAGE_SIZE, req.storePage * STORE_PAGE_SIZE),
    products: items.slice((page - 1) * LOCATION_PAGE_SIZE, page * LOCATION_PAGE_SIZE),
  };
}

export async function pagedCatalog(req: Request): Promise<PageData | null> {
  const filters = req.kind === 'category' ? req.filters : {};
  const args = {
    p_kind: req.kind,
    p_category: req.kind === 'location' || req.category === 'all' ? null : req.category,
    p_area: (req.kind === 'category' ? filters.area : req.area) ?? null,
    p_size: filters.size ? sizeKey(filters.size) : null,
    p_max: filters.maxPrice ?? null, p_available: !!filters.onlyAvailable,
    p_page: req.kind === 'directory' ? 1 : req.page || 1,
    p_store_page: req.kind === 'category' ? 1 : req.storePage,
  };
  // Identical RPC arguments, including both location pages, share the revision-checked key.
  // Earlier directory entries contained only the current page’s area names.
  const scope = (req.kind === 'directory' ? 'paged:directory-v2:' : 'paged:') + JSON.stringify(Object.values(args));
  const value = await publicRead(scope, async db => {
    const { data, error } = await db.rpc('catalog_page', args);
    if (error || !validPage(data)) throw new Error('catalog_page_unavailable');
    if (req.kind === 'category') {
      for (const store of data.stores) {
        const digits = whatsappNumber(store.whatsapp ?? '');
        store.whatsapp = digits ? '+' + digits : undefined;
        store.phone = storeContactNumber(store.phone ?? '') || undefined;
      }
    }
    return data;
  }, process.env.NODE_ENV === 'development' ? demoPage(req) : undefined);
  if (value?.source === 'demo') return value as PageData;
  return validPage(value) ? initialGrid(value) : null;
}

export async function categoryCatalogPage(category: Product['category'], query: CategoryQuery) {
  const { page, filters } = readCategoryQuery(query);
  const catalog = await pagedCatalog({ kind: 'category', page, filters, category });
  const results = catalog?.source === 'demo'
    ? categoryResults(catalog.products, catalog.areas, query)
    : categoryPageResults(query, catalog?.areas ?? [], catalog?.sizes ?? [], catalog?.products ?? [], catalog?.totalProducts ?? 0);
  return { catalog, results };
}
