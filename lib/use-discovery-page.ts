'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CatalogData } from './catalog';
import { DISPLAY_BATCH } from './discovery-state';
import { sharePublicRead } from './catalog-pending';
import { publicReader } from './catalog-client';
import type { DiscoveryFilters } from './catalog-reader';
import { requestDiscoveryPage } from './discovery-request';
import { mapCoordinates } from './map-location';
import { DEMO_STORE_IDS } from './demo-filter';

type PageState = { key: string; refresh?: number; data: CatalogData | null; error?: boolean };

// Re-submitting the same search starts on page one. Only browser Back
// explicitly restores a larger limit for the current set of results.
export function useDiscoveryLimit(key: string, refresh?: number) {
  const [page, setPage] = useState<{ key: string; refresh?: number; limit: number }>();
  const limit = page?.key === key && page.refresh === refresh ? page.limit : DISPLAY_BATCH;
  const setLimit = useCallback((limit: number) => setPage({ key, refresh, limit }), [key, refresh]);
  return [limit, setLimit] as const;
}

// Keep earlier pages for comparisons and the related-store shelf, deduplicating
// records that moved between reads. A page never overwrites a different filter.
function appendPage(previous: CatalogData | null, page: CatalogData): CatalogData {
  if (!previous || !page.discovery) return page;
  const products = new Map(previous.products.map(item => [item.id, item]));
  for (const item of page.products) if (!products.has(item.id)) products.set(item.id, item);
  const stores = new Map(previous.stores.map(item => [item.id, item]));
  for (const item of page.stores) if (!stores.has(item.id)) stores.set(item.id, item);
  const counts = new Map<string, number>();
  for (const item of products.values()) counts.set(item.storeId, (counts.get(item.storeId) ?? 0) + 1);
  return {
    ...previous, products: [...products.values()],
    stores: [...stores.values()].map(item => ({ ...item, products: counts.get(item.id) ?? 0 })),
    discovery: { ...previous.discovery, total: page.discovery.total, after: page.discovery.after },
  };
}

export function useDiscoveryPage(
  initial: CatalogData | null, key: string, useInitial: boolean, limit: number, refresh?: number,
) {
  const [loaded, setLoaded] = useState<PageState | null>(null);
  const enabled = initial?.source === 'database';
  const state = loaded?.key === key && loaded.refresh === refresh ? loaded : null;
  const data = state?.data ?? (useInitial || !enabled ? initial : null);
  const error = Boolean(state?.error);
  const needsPage = enabled && !error && (!data || (Boolean(data.discovery?.after) && data.products.length < limit));

  useEffect(() => {
    if (!needsPage) return;
    const controller = new AbortController();
    const signal = controller.signal;
    // Avoid reading every intermediate value of the budget slider.
    const timer = setTimeout(async () => {
      try {
        const filters: DiscoveryFilters = JSON.parse(key);
        const after = data?.discovery?.after;
        const next = await sharePublicRead(`page:${JSON.stringify([key, after, refresh])}`, signal, shared =>
          requestDiscoveryPage(filters, after, shared));
        if (!signal.aborted) setLoaded({ key, refresh, data: appendPage(data, next) });
      } catch {
        if (!signal.aborted) setLoaded({ key, refresh, data, error: true });
      }
    }, data ? 0 : 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [data, key, refresh, needsPage]);

  return { data, error, loading: needsPage, retry: () => setLoaded(current => current && { ...current, error: false }) };
}

// A saved comparison may point well beyond the first page or current filter.
export function useComparisonRecords(ids: string[]) {
  const key = ids.filter(id => /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)).slice(0, 3).join(',');
  const request = useMemo(() => ({ key }), [key]);
  const [state, setState] = useState<{ request: typeof request; data: CatalogData | null } | null>(null);
  const current = state?.request === request ? state : null;
  const loading = Boolean(key) && !current;
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const { signal } = controller;
    sharePublicRead(`compare:${request.key}`, signal, shared =>
      requestDiscoveryPage({ ids: request.key.split(',') }, undefined, shared))
      .then(data => { if (!signal.aborted) setState({ request, data }); })
      .catch(() => { if (!signal.aborted) setState({ request, data: null }); });
    return () => controller.abort();
  }, [request, loading]);
  // Only the visible failure can be retried. A second click cannot restart
  // the pending read or discard a later successful comparison.
  const error = current?.data === null;
  const retry = () => { if (error) setState(previous => previous === current ? null : previous); };
  return { data: current?.data, ready: !key || Boolean(current?.data), loading, error, retry };
}

// Exact device coordinates never leave the browser. Only a deliberate nearby
// search loads the public pin index, with no addresses, photos or shop details.
export async function publicPins(signal: AbortSignal) {
  const db = publicReader();
  const pins: { id: string; areaId: string; latitude: number; longitude: number }[] = [];
  let last = '';
  for (;;) {
    const request = db.from('stores').select('id,area_id,latitude,longitude,location_url')
      .eq('status','active').order('id').limit(500);
    if (last) request.gt('id', last);
    const { data, error } = await request.abortSignal(signal);
    signal.throwIfAborted();
    if (error || !data) throw new Error('location_unavailable');
    for (const row of data) {
      if (DEMO_STORE_IDS.has(row.id)) continue;
      const position = Number.isFinite(row.latitude) && Number.isFinite(row.longitude)
        ? { latitude: Number(row.latitude), longitude: Number(row.longitude) }
        : row.location_url && mapCoordinates(row.location_url);
      if (position) pins.push({ id: row.id, areaId: row.area_id, ...position });
    }
    if (data.length < 500) return pins;
    last = data[data.length - 1].id;
  }
}
