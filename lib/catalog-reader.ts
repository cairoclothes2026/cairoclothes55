import type { SupabaseClient } from '@supabase/supabase-js';
import type { CatalogData, Product, Store } from './catalog';
import { whatsappNumber, storeContactNumber } from './whatsapp';
import { parseMapLocation } from './map-location';
import { filterDemoStores, filterDemoProducts, filterDemoCoupons } from './demo-filter';

type AreaRow = { id: string; name_ar: string; name_en: string };
type StoreRow = { id: string; slug: string; name_ar: string; name_en: string; description_ar: string | null; description_en: string | null; area_id: string; address_ar: string; address_en: string; location_url: string | null; whatsapp: string | null; phone: string | null; latitude: number | null; longitude: number | null };
type ProductRow = { updated_at?: string; piece_type: string | null; colors: string[]; pattern: string | null; fabric: string | null; id: string; store_id: string; name_ar: string; name_en: string; description_ar?: string | null; description_en?: string | null; category: Product['category']; price_egp: number | string; discount_percent: number | string; sizes: string[]; images: string[]; available: boolean };
type CouponRow = { id: string; store_id: string; product_id: string | null; title_ar?: string; title_en?: string; description_ar?: string | null; description_en?: string | null; code?: string; discount_percent: number | string };

const areaFields = 'id,name_ar,name_en';
const storeFields = 'id,slug,name_ar,name_en,description_ar,description_en,area_id,address_ar,address_en,location_url,phone,whatsapp,latitude,longitude';
// Discovery searches names and garment attributes. Copy and coupon codes belong on detail pages.
const cardFields = 'id,store_id,name_ar,name_en,category,piece_type,colors,pattern,fabric,price_egp,discount_percent,sizes,images,available';
const productFields = `${cardFields},description_ar,description_en,updated_at`;
const badgeFields = 'id,store_id,product_id,discount_percent';
const couponFields = `${badgeFields},title_ar,title_en,description_ar,description_en,code`;

function mapProducts(productRows: ProductRow[], coupons: CouponRow[], storeAreas: Map<string, string>) {
  productRows = filterDemoProducts(productRows);
  const productStores = new Map(productRows.map((product) => [product.id, product.store_id]));
  coupons = filterDemoCoupons(coupons, new Set(storeAreas.keys()), productStores);

  const productOffers = new Map(coupons.filter((coupon) => coupon.product_id).map((coupon) => [coupon.product_id, Number(coupon.discount_percent)]));
  const products: Product[] = productRows.map((product) => {
    return {
      id: product.id,
      ar: product.name_ar,
      en: product.name_en,
      piece_type: product.piece_type ?? undefined,
      colors: product.colors ?? [],
      pattern: product.pattern ?? undefined,
      fabric: product.fabric ?? undefined,
      descriptionAr: product.description_ar ?? undefined,
      descriptionEn: product.description_en ?? undefined,
      category: product.category,
      price: Number(product.price_egp),
      discountPercent: Number(product.discount_percent ?? 0),
      storeId: product.store_id,
      areaId: storeAreas.get(product.store_id) ?? '',
      color: '#ECE8DF',
      updatedAt: product.updated_at,
      image: product.images?.[0] ?? undefined,
      sizes: product.sizes ?? [],
      available: product.available,
      offer: productOffers.get(product.id),
    };
  }).filter((product) => product.areaId);
  return { products, coupons };
}

function inventory(products: Product[]) {
  const storeInventory = new Map<string, { count: number; image?: string }>();
  for (const product of products) {
    const existing = storeInventory.get(product.storeId);
    if (existing) existing.count++;
    else storeInventory.set(product.storeId, { count: 1, image: product.image });
  }
  return storeInventory;
}

function assemble(areaRows: AreaRow[], storeRows: StoreRow[], productRows: ProductRow[], couponRows: CouponRow[]): CatalogData {
  const areas = areaRows.map((area) => ({ id: area.id, ar: area.name_ar, en: area.name_en }));
  storeRows = filterDemoStores(storeRows);
  const { products, coupons } = mapProducts(productRows, couponRows, new Map(storeRows.map((s) => [s.id, s.area_id])));
  const storeInventory = inventory(products);
  const firstCoupon = new Map<string, CouponRow>();
  for (const coupon of coupons) {
    if (!firstCoupon.has(coupon.store_id)) firstCoupon.set(coupon.store_id, coupon);
  }
  const stores: Store[] = storeRows.map((store) => {
    const storeProducts = storeInventory.get(store.id);
    const digits = whatsappNumber(store.whatsapp ?? '');
    const sampleCoupon = firstCoupon.get(store.id);
    const offer = sampleCoupon?.code != null ? {
      titleAr: sampleCoupon.title_ar ?? '',
      titleEn: sampleCoupon.title_en ?? '',
      descriptionAr: sampleCoupon.description_ar ?? '',
      descriptionEn: sampleCoupon.description_en ?? '',
      code: sampleCoupon.code,
      discountPercent: Number(sampleCoupon.discount_percent),
    } : undefined;
    return {
      id: store.id,
      slug: store.slug,
      ar: store.name_ar,
      en: store.name_en,
      areaId: store.area_id,
      addressAr: store.address_ar,
      addressEn: store.address_en,
      locationUrl: parseMapLocation(store.location_url) || undefined,
      latitude: store.latitude ?? undefined,
      longitude: store.longitude ?? undefined,
      whatsapp: digits ? '+' + digits : undefined,
      phone: storeContactNumber(store.phone ?? '') || undefined,
      products: storeProducts?.count ?? 0,
      image: storeProducts?.image ?? '/images/store-placeholder.svg',
      descriptionAr: store.description_ar ?? '',
      descriptionEn: store.description_en ?? '',
      offer,
    };
  });

  return { areas, stores, products, source: 'database' };
}

type Page<T> = { data: T[] | null; error: { message: string } | null; count: number | null };

type PageQuery<T> = PromiseLike<Page<T>> & { abortSignal(signal: AbortSignal): unknown };

async function readPages<T>(fetchPage: (offset: number, end: number, first: boolean) => PageQuery<T>, signal?: AbortSignal) {
  const rows: T[] = [];
  let total = Infinity;
  while (rows.length < total) {
    signal?.throwIfAborted();
    const query = fetchPage(rows.length, rows.length + 499, rows.length === 0);
    if (signal) query.abortSignal(signal);
    const page = await query;
    signal?.throwIfAborted();
    if (page.error) throw new Error('catalog_unavailable');
    if (!page.data?.length) break;
    if (page.count !== null) total = page.count;
    rows.push(...page.data);
  }
  return rows;
}

export function logCatalogFailure(operation: 'coupons' | 'catalog' | 'product' | 'next page', error: unknown) {
  // Database messages can contain URLs, parameters or identifiers.
  console.warn('[catalog]', operation, error instanceof TypeError ? 'TypeError' : error instanceof Error ? 'Error' : 'Unknown');
}

async function readCoupons(db: SupabaseClient, filter: { productIds?: string[]; storeId?: string } = {}, signal?: AbortSignal) {
  if (filter.productIds?.length === 0) return [];
  return readPages<CouponRow>((a, b, first) => {
    const options = first ? { count: 'exact' as const } : {};
    const table = db.from('coupons');
    const query = (filter.productIds ? table.select(badgeFields, options) : table.select(couponFields, options))
      .eq('active', true).order('id').range(a, b);
    if (filter.productIds) query.in('product_id', filter.productIds);
    if (filter.storeId) query.eq('store_id', filter.storeId);
    return query;
  }, signal).catch((error: unknown) => {
    signal?.throwIfAborted();
    logCatalogFailure('coupons', error);
    return [];
  });
}

function readProducts(db: SupabaseClient, filter: { storeId?: string; category?: Product['category']; cards?: boolean }, signal?: AbortSignal) {
  return readPages<ProductRow>((a, b, first) => {
    const options = first ? { count: 'exact' as const } : {};
    const table = db.from('products');
    // The store grid links to the detail page, but never renders long descriptions.
    const query = (filter.category || filter.cards ? table.select(cardFields, options) : table.select(productFields, options))
      .eq('active', true).order('created_at', { ascending: false }).order('id').range(a, b);
    if (filter.category) query.eq('category', filter.category);
    if (filter.storeId) query.eq('store_id', filter.storeId);
    return query;
  }, signal);
}

function activeAreas(db: SupabaseClient, signal?: AbortSignal) {
  return readPages<AreaRow>((a, b, first) => db.from('areas').select(areaFields, first ? { count: 'exact' } : {}).eq('active', true).order('name_en').order('id').range(a, b), signal);
}

// The picker lists all active areas, including those with no published shops.
export async function readAreaCatalog(db: SupabaseClient): Promise<CatalogData> {
  return assemble(await activeAreas(db), [], [], []);
}

export async function readCatalog(db: SupabaseClient, mode: 'all' | 'discovery' | Product['category'] = 'all', signal?: AbortSignal): Promise<CatalogData> {
  if (mode === 'discovery') return readDiscoveryPage(db, { columns: 5, metadata: true }, undefined, signal);
  const category = mode === 'all' ? undefined : mode;
  const [areas, stores, page] = await Promise.all([
    activeAreas(db, signal),
    readPages<StoreRow>((a, b, first) => db.from('stores').select(storeFields, first ? { count: 'exact' } : {}).eq('status', 'active').order('name_en').order('id').range(a, b), signal),
    Promise.all([
      readProducts(db, { category }, signal),
      category ? [] : readCoupons(db, {}, signal),
    ]).then(([rows, coupons]) => ({ rows, coupons })),
  ]);
  return assemble(areas, stores, page.rows, page.coupons);
}

/** A store page never needs another shop's products, coupon descriptions or contact details. */
export async function readStore(db: SupabaseClient, slug: string, signal?: AbortSignal, projection: 'full' | 'cards' = 'full'): Promise<CatalogData> {
  signal?.throwIfAborted();
  const query = db.from('stores').select(storeFields).eq('slug', slug).eq('status', 'active');
  if (signal) query.abortSignal(signal);
  const store = await query.maybeSingle<StoreRow>();
  signal?.throwIfAborted();
  if (store.error) throw new Error('store_unavailable');
  if (!store.data || !filterDemoStores([store.data]).length) return assemble([], [], [], []);
  const filter = { storeId: store.data.id };
  const areaQuery = db.from('areas').select(areaFields).eq('id', store.data.area_id).eq('active', true);
  if (signal) areaQuery.abortSignal(signal);
  const [area, products, coupons] = await Promise.all([
    areaQuery.maybeSingle<AreaRow>(),
    readProducts(db, { ...filter, cards: projection === 'cards' }, signal),
    readCoupons(db, filter, signal),
  ]);
  signal?.throwIfAborted();
  if (area.error) throw new Error('area_unavailable');
  return assemble(area.data ? [area.data] : [], [store.data], products, coupons);
}

export async function readProduct(db: SupabaseClient, id: string, signal?: AbortSignal): Promise<CatalogData> {
  signal?.throwIfAborted();
  const empty = () => assemble([], [], [], []);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return empty();
  const listing = db.from('products').select(productFields).eq('id', id).eq('active', true);
  if (signal) listing.abortSignal(signal);
  const product = await listing.maybeSingle<ProductRow>();
  signal?.throwIfAborted();
  if (product.error) throw new Error('product_unavailable');
  if (!product.data || !filterDemoProducts([product.data]).length) return empty();
  const shop = db.from('stores').select(storeFields).eq('id', product.data.store_id).eq('status', 'active');
  if (signal) shop.abortSignal(signal);
  const store = await shop.maybeSingle<StoreRow>();
  signal?.throwIfAborted();
  if (store.error) throw new Error('store_unavailable');
  if (!store.data) return empty();
  const district = db.from('areas').select(areaFields).eq('id', store.data.area_id).eq('active', true);
  if (signal) district.abortSignal(signal);
  const area = await district.maybeSingle<AreaRow>();
  signal?.throwIfAborted();
  if (area.error) throw new Error('area_unavailable');
  return assemble(area.data ? [area.data] : [], [store.data], [product.data], []);
}

// Only anonymous RLS-visible cards and the stores for that page. Comparison
// deep links use the same projection for at most three explicit product IDs.
export type DiscoveryFilters = {
  columns?: number;
  order?: 'ascending' | 'descending' | 'featured';
  query?: string;
  skipTotal?: boolean;
  category?: Product['category'] | null;
  area?: string;
  size?: string;
  onlyAvailable?: boolean;
  maxPrice?: number;
  attributes?: Record<string, string>;
  nearby?: string[];
  ids?: string[];
  metadata?: boolean;
};
type DiscoveryResponse = {
  rows: ProductRow[]; stores: StoreRow[]; areas?: AreaRow[]; badges?: CouponRow[];
  sizes?: string[]; categories?: Product['category'][]; publishedAreas?: string[];
  cursor: (string | number)[] | null; total: number;
};

export async function readDiscoveryPage(
  db: SupabaseClient, filters: DiscoveryFilters, after?: (string | number)[], signal?: AbortSignal,
): Promise<CatalogData> {
  signal?.throwIfAborted();
  const query = db.rpc('cc_discovery_page', { p_filters: filters, p_after: after ?? null });
  if (signal) query.abortSignal(signal);
  const { data, error } = await query;
  signal?.throwIfAborted();
  const result = data as DiscoveryResponse;
  if (error || !result || (!(filters.skipTotal && after && result.total === null) &&
      (!Number.isSafeInteger(result.total) || result.total < 0)) || !Array.isArray(result.rows) || result.rows.length > 20 ||
      !Array.isArray(result.stores) || result.stores.length > result.rows.length ||
      (result.cursor !== null && (!Array.isArray(result.cursor) || result.cursor.length !== 6 ||
        !result.rows.length || JSON.stringify(result.cursor) === JSON.stringify(after)))) {
    throw new Error('discovery_unavailable');
  }
  // During a rolling migration an earlier RPC may not yet inline offer badges.
  const coupons = result.badges ?? (result.rows.length
    ? await readCoupons(db, { productIds: result.rows.map(p => p.id) }, signal) : []);
  const page = assemble(result.areas ?? [], result.stores, result.rows, coupons);
  if (page.products.length !== result.rows.length) throw new Error('invalid_discovery_page');
  page.discovery = {
    after: result.cursor ?? undefined, total: result.total, sizes: result.sizes,
    categories: result.categories, publishedAreas: result.publishedAreas,
  };
  return page;
}
