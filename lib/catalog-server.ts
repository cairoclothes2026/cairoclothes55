import { after } from 'next/server';
import { readVersionedCatalog } from './catalog-cache';
import { cache } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData, type Product } from '@/lib/catalog';
import { logCatalogFailure, readCatalog, readProduct, readStore } from './catalog-reader';

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

/** Read the public RLS-protected catalog on the server so crawlers receive real page content in the first HTML response. */
async function publicRead(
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
      db: { timeout: 12_000 },
      global: {
        fetch: async (input, init) => {
          try {
            const response = await fetch(input, { ...(init ?? {}), cache: 'no-store' });
            if (!response.ok) healthy = false;
            return response;
          } catch (error) { healthy = false; throw error; }
        },
      },
    });

    return await readVersionedCatalog(scope, async () => {
      const { data, error } = await supabase.rpc('catalog_cache_revision', {}, { get: true })
        .abortSignal(AbortSignal.timeout(1800));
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
  return publicRead('catalog:discovery', (db) => readCatalog(db, 'discovery'));
}

// React.cache deduplicates this render. The edge cache only serves an anonymous, revision-checked catalog.
export const getPublicCatalog = cache((id?: string, mode: 'all' | 'discovery' = 'all') => id === undefined
  ? publicRead('catalog:' + mode, (db) => readCatalog(db, mode))
  : publicRead('product:' + id, (db) => readProduct(db, id)));

export const getCategoryCatalog = cache((category: Product['category']) =>
  publicRead('category:' + category, (db) => readCatalog(db, category), {
    ...demoCatalog, products: demoProducts.filter((item) => item.category === category),
  }));

export const getStoreCatalog = cache((slug: string) => {
  const stores = demoStores.filter((item) => item.slug === slug);
  return publicRead('store:' + slug, (db) => readStore(db, slug), {
    ...demoCatalog, stores, products: demoProducts.filter((item) => item.storeId === stores[0]?.id),
  });
});
