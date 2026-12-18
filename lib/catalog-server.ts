import { cache } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData, type Product } from '@/lib/catalog';
import { logCatalogFailure, readCatalog, readProduct, readStore } from './catalog-reader';

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

/** Read the public RLS-protected catalog on the server so crawlers receive real page content in the first HTML response. */
async function publicRead(
  operation: 'catalog' | 'product',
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
    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      db: { timeout: 12_000 },
      global: {
        fetch: (input, init) => fetch(input, { ...(init ?? {}), cache: 'no-store' }),
      },
    });

    return await read(supabase);
  } catch (error) {
    logCatalogFailure(operation, error);
    return null;
  }
}

// React.cache reuses metadata + page reads for this render only. Never share responses across requests.
export const getPublicCatalog = cache((id?: string, mode: 'all' | 'discovery' = 'all') => id === undefined
  ? publicRead('catalog', (db) => readCatalog(db, mode))
  : publicRead('product', (db) => readProduct(db, id)));

export const getCategoryCatalog = cache((category: Product['category']) =>
  publicRead('catalog', (db) => readCatalog(db, category), {
    ...demoCatalog, products: demoProducts.filter((item) => item.category === category),
  }));

export const getStoreCatalog = cache((slug: string) => {
  const stores = demoStores.filter((item) => item.slug === slug);
  return publicRead('catalog', (db) => readStore(db, slug), {
    ...demoCatalog, stores, products: demoProducts.filter((item) => item.storeId === stores[0]?.id),
  });
});
