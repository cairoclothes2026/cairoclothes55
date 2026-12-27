'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData } from '@/lib/catalog';
import { isSupabaseConfigured } from '@/lib/supabase';
import { logCatalogFailure } from './catalog-reader';
import { recoverCatalog, type CatalogScope } from './catalog-recovery';

export type { CatalogData } from '@/lib/catalog';
type CatalogResult = { data: CatalogData | null; error: string | null };

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

// Match the server's anonymous policy even when a merchant is signed in.
export function publicReader() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => null,
    db: { timeout: 12_000 },
  });
}

export function useCatalog(initial: CatalogData | null, mode: CatalogScope) {
  const initialData = initial?.source === 'database' || process.env.NODE_ENV === 'development' ? initial : null;
  const [attempt, setAttempt] = useState(0);
  // Never paint a previous route's recovery result while the next request starts.
  const request = useMemo(() => ({ initialData, mode, attempt }), [initialData, mode, attempt]);
  const [result, setResult] = useState<(CatalogResult & { request: typeof request }) | null>(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    if (request.initialData || !configured) return;
    const controller = new AbortController();
    recoverCatalog(request.mode, controller.signal, publicReader)
      .then((data) => { if (!controller.signal.aborted) setResult({ request, data, error: null }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        logCatalogFailure('catalog', error);
        setResult({ request, data: null, error: 'Unable to load the catalog.' });
      });
    return () => controller.abort();
  }, [request, configured]);

  function retry() {
    if (!configured) return window.location.reload();
    setAttempt(value => value + 1);
  }
  if (initialData) return { data: initialData, loading: false, error: null, retry };
  if (!configured) {
    const demo = process.env.NODE_ENV === 'development' ? demoCatalog : null;
    return { data: demo, loading: false, error: demo ? null : 'Catalog unavailable.', retry };
  }
  const active = result?.request === request ? result : null;
  return { data: active?.data ?? null, loading: !active, error: active?.error ?? null, retry };
}
