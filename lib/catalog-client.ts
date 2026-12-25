'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { areas as demoAreas, products as demoProducts, stores as demoStores, type CatalogData } from '@/lib/catalog';
import { isSupabaseConfigured } from '@/lib/supabase';
import { logCatalogFailure, readCatalog, readMoreProducts } from './catalog-reader';
import { sharePublicRead } from './catalog-pending';

export type { CatalogData } from '@/lib/catalog';
type CatalogState = { data: CatalogData | null; loading: boolean; error: string | null };

const demoCatalog: CatalogData = { areas: demoAreas, stores: demoStores, products: demoProducts, source: 'demo' };

// Match the server's anonymous policy even when a merchant is signed in.
export function publicReader() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => null,
    db: { timeout: 12_000 },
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
    const controller = new AbortController();
    sharePublicRead(mode, controller.signal, (signal) => readCatalog(publicReader(), mode, signal))
      .then((data) => { if (!controller.signal.aborted) setState({ data, loading: false, error: null }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        logCatalogFailure('catalog', error);
        setState({ data: null, loading: false, error: 'Unable to load the catalog.' });
      });
    return () => controller.abort();
  }, [initialData, mode, attempt]);

  const loadNext = useCallback(async (signal: AbortSignal) => {
    const snapshot = state.data;
    if (!snapshot?.nextPage) return;
    try {
      const data = await sharePublicRead(snapshot, signal, (sharedSignal) => readMoreProducts(publicReader(), snapshot, sharedSignal));
      if (!signal.aborted) setState((current) => current.data === snapshot ? { data, loading: false, error: null } : current);
    } catch (error) {
      if (signal.aborted) return;
      logCatalogFailure('next page', error);
      setState((current) => current.data === snapshot ? { ...current, error: 'Unable to load more pieces.' } : current);
    }
  }, [state.data]);

  function retry() {
    setState((current) => ({ data: current.data, loading: !current.data, error: null }));
    if (!state.data) setAttempt((value) => value + 1);
  }
  return { ...state, loadNext, retry };
}
