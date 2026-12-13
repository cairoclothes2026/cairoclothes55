'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData } from '@/lib/catalog';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { logCatalogFailure, readCatalog, readMoreProducts } from './catalog-reader';

export type { CatalogData } from '@/lib/catalog';
type CatalogState = { data: CatalogData | null; loading: boolean; error: string | null };

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

// Match the server's anonymous policy even when a merchant is signed in.
function publicReader() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => null,
  });
}

export function useCatalog(initialData: CatalogData | null = null, mode: 'all' | 'discovery' = 'all') {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<CatalogState>(() => initialData
    ? { data: initialData, loading: false, error: null }
    : isSupabaseConfigured()
      ? { data: null, loading: true, error: null }
      : { data: process.env.NODE_ENV === 'development' ? demoCatalog : null, loading: false, error: null });

  useEffect(() => {
    if (initialData || !isSupabaseConfigured()) return;
    let cancelled = false;
    readCatalog(mode === 'discovery' ? publicReader() : createSupabaseBrowserClient(), mode)
      .then((data) => { if (!cancelled) setState({ data, loading: false, error: null }); })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unable to load the catalog.';
        if (!cancelled) setState({ data: null, loading: false, error: message });
      });
    return () => { cancelled = true; };
  }, [initialData, mode, attempt]);

  const loadNext = useCallback(async (signal: AbortSignal) => {
    if (!state.data?.nextPage) return;
    try {
      const data = await readMoreProducts(publicReader(), state.data, signal);
      if (!signal.aborted) setState({ data, loading: false, error: null });
    } catch (error) {
      if (signal.aborted) return;
      logCatalogFailure('next page', error);
      setState((current) => ({ ...current, error: 'Unable to load more pieces.' }));
    }
  }, [state.data]);

  function retry() {
    setState((current) => ({ data: current.data, loading: !current.data, error: null }));
    if (!state.data) setAttempt((value) => value + 1);
  }
  return { ...state, loadNext, retry };
}
