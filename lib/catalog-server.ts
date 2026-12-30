import { after } from 'next/server';
import { readVersionedCatalog, revisionCircuit } from './catalog-cache';
import { cache } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData } from '@/lib/catalog';
import { logCatalogFailure, readAreaCatalog, readCatalog, readProduct, readStore } from './catalog-reader';

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };
const scopeProbe = revisionCircuit();
const catalogProbe = revisionCircuit();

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
      db: { timeout: 12_000 },
      global: {
        fetch: async (input, init) => {
          try {
            // The Worker has no browser cookie jar. Only the anonymous client's
            // headers are sent. Stop redirects before forwarding them to any other origin.
            const response = await fetch(input, { ...(init ?? {}), cache: 'no-store', credentials: 'omit', redirect: 'manual' });
            if (response.status >= 300 && response.status < 400) throw new Error('unexpected_catalog_redirect');
            if (!response.ok) healthy = false;
            return response;
          } catch (error) { healthy = false; throw error; }
        },
      },
    });

    // Keep a separate cache key per filter. Only the revision source is shared.
    const channel = scope.startsWith('paged:directory-v2:') ? 'directory'
      : /^(product:|store:|catalog:areas$)/.test(scope) ? scope : null;
    const probe = channel ? scopeProbe : catalogProbe;
    return await readVersionedCatalog(scope, () => probe(async () => {
      const revision = channel
        ? supabase.rpc('cc_scope_revision', { p_scope: channel }, { get: true })
        : supabase.rpc('catalog_cache_revision', {}, { get: true });
      const { data, error } = await revision.abortSignal(AbortSignal.timeout(1800));
      return !error && typeof data === 'string' ? data : null;
    }), () => read(supabase), () => healthy, typeof caches === 'undefined' ? undefined : caches,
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
  return publicRead('store:' + slug, (db) => readStore(db, slug, undefined, 'cards'), {
    ...demoCatalog, stores, products: demoProducts.filter((item) => item.storeId === stores[0]?.id),
  });
});

export const getStoreAreas = cache(async () => {
  const catalog = await publicRead('catalog:areas', readAreaCatalog);
  return catalog?.areas;
});
