import { after } from 'next/server';
import { readVersionedCatalog } from './catalog-cache';
import { cache } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData } from '@/lib/catalog';
import { logCatalogFailure, readAreaCatalog, readCatalog, readProduct, readStore } from './catalog-reader';

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

// Only fixed PostgREST endpoints are tracked in this isolate. A failed revision
// probe bypasses caching without blocking the live data endpoint or any writes.
const publicEndpoints = new Set(['catalog_cache_revision', 'cc_scope_revision', 'cc_discovery_page',
  'catalog_page', 'products', 'stores', 'areas', 'coupons']);
const outages = new Map<string, { failures: number; retryAt: number }>();

async function catalogFetch(input: RequestInfo | URL, init?: RequestInit) {
  const endpoint = new URL(input instanceof Request ? input.url : input).pathname.split('/').pop() ?? '';
  const options = { ...init, cache: 'no-store', redirect: 'manual', credentials: 'omit' } as const;
  if (!publicEndpoints.has(endpoint)) return fetch(input, options);
  const state = outages.get(endpoint) ?? { failures: 0, retryAt: 0 };
  const now = Date.now();
  if (state.retryAt > now) return new Response(null, { status: 503 });
  // Allow a single recovery probe during the next two-second interval.
  if (state.retryAt) state.retryAt = now + 2_000;
  const probe = state.retryAt;
  outages.set(endpoint, state);
  let failed = true;
  try {
    const response = await fetch(input, options);
    failed = [502, 503, 504, 520, 521, 522, 523, 524].includes(response.status);
    return response;
  } finally {
    // A late response from before the pause cannot extend it or cancel a probe.
    if (state.retryAt === probe) {
      if (!failed) { state.failures = 0; state.retryAt = 0; }
      else if (++state.failures >= 3) state.retryAt = Date.now() + 2_000;
    }
  }
}

/** Read the public RLS-protected catalog on the server so crawlers receive real page content in the first HTML response. */
export async function publicRead(
  scope: string,
  read: (db: SupabaseClient) => Promise<CatalogData>,
  demo: CatalogData = demoCatalog,
): Promise<CatalogData | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const isDev = process.env.NODE_ENV === 'development';
  if (!url || !key) {
    return isDev ? demo : null;
  }

  try {
    let healthy = true;
    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      db: { timeout: 12_000, retry: false },
      global: {
        fetch: async (input, init) => {
          try {
            const response = await catalogFetch(input, init);
            if (!response.ok) healthy = false;
            return response;
          } catch (error) { healthy = false; throw error; }
        },
      },
    });

    // Keep a separate cache key per filter. Only the revision source is shared.
    const channel = scope.startsWith('paged:directory-v2:') ? 'directory'
      : /^(product:|store:|catalog:areas$)/.test(scope) ? scope : null;
    return await readVersionedCatalog(scope, async () => {
      const revision = channel
        ? supabase.rpc('cc_scope_revision', { p_scope: channel }, { get: true })
        : supabase.rpc('catalog_cache_revision', {}, { get: true });
      const { data, error } = await revision.abortSignal(AbortSignal.timeout(1800));
      return !error && typeof data === 'string' ? data : null;
    }, () => read(supabase), () => healthy, typeof caches === 'undefined' ? undefined : caches,
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ?? '', job => {
        try { after(() => job); } catch { /* The already started job is best effort. */ }
      });
  } catch (error) {
    logCatalogFailure(scope.startsWith('product:') ? 'product' : 'catalog', error);
    return null;
  }
}

// Background retries must not share a failed React render result.
export function warmDiscovery() {
  return publicRead('catalog:discovery-v2', (db) => readCatalog(db, 'discovery'));
}

// React.cache deduplicates this render. The edge cache only serves an anonymous, revision-checked catalog.
export const getPublicCatalog = cache((id?: string, mode: 'all' | 'discovery' = 'all') => id === undefined
  ? publicRead(mode === 'discovery' ? 'catalog:discovery-v2' : 'catalog:all', (db) => readCatalog(db, mode))
  : publicRead('product:' + id, (db) => readProduct(db, id)));

export const getStoreCatalog = cache((slug: string) => {
  const stores = demoStores.filter((item) => item.slug === slug);
  return publicRead('store:' + slug, (db) => readStore(db, slug), {
    ...demoCatalog, stores, products: demoProducts.filter((item) => item.storeId === stores[0]?.id),
  });
});

export const getStoreAreas = cache(async () => {
  const catalog = await publicRead('catalog:areas', readAreaCatalog);
  return catalog?.areas;
});
