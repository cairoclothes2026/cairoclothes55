'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CatalogData } from './catalog';
import { sharePublicRead } from './catalog-pending';
import { publicReader } from './catalog-client';
import { readDiscoveryPage, type DiscoveryFilters } from './catalog-reader';
import { mapCoordinates } from './map-location';
import { DEMO_STORE_IDS } from './demo-filter';

type PageState = { data: CatalogData | null; error?: boolean };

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
  // A → B → A may happen before B's debounce finishes. Never bring back a
  // previous A result or a failed request just because its filters match.
  const request = useMemo(() => ({ key, refresh }), [key, refresh]);
  const [loaded, setLoaded] = useState<(PageState & { request: typeof request }) | null>(null);
  const enabled = initial?.source === 'database';
  const state = loaded?.request === request ? loaded : null;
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
          readDiscoveryPage(publicReader(), filters, after, shared));
        if (!signal.aborted) setLoaded({ request, data: appendPage(data, next) });
      } catch {
        if (!signal.aborted) setLoaded({ request, data, error: true });
      }
    }, data ? 0 : 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [data, key, refresh, request, needsPage]);

  return { data, error, loading: needsPage, retry: () => setLoaded(current => current && { ...current, error: false }) };
}

// A saved comparison may point well beyond the first page or current filter.
export function useComparisonRecords(ids: string[]) {
  const key = ids.filter(id => /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)).slice(0, 3).join(',');
  const [state, setState] = useState<(PageState & { key: string }) | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    sharePublicRead(`compare:${key}`, signal, shared =>
      readDiscoveryPage(publicReader(), { ids: key.split(',') }, undefined, shared))
      .then(data => { if (!signal.aborted) setState({ key, data }); })
      .catch(() => { if (!signal.aborted) setState({ key, data: null, error: true }); });
    return () => controller.abort();
  }, [key, attempt]);
  const current = state?.key === key ? state : null;
  return { data: current?.data, ready: !key || Boolean(current?.data), error: current?.error, retry: () => retry(n => n + 1) };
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
