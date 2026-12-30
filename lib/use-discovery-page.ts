'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CatalogData } from './catalog';
import { sharePublicRead } from './catalog-pending';
import { requestDiscoveryPage } from './discovery-request';
import type { DiscoveryFilters } from './catalog-reader';
import type { PageBookmark } from './discovery-state';

export type PreparedPage = { key: string; data: CatalogData };
export async function prepareSearch(key: string, term: string): Promise<PreparedPage> {
  const filters = { ...JSON.parse(key), query: term };
  const data = await requestDiscoveryPage(filters);
  return { key: JSON.stringify(filters), data };
}

type PageState = { data: CatalogData | null; error?: boolean; bookmarks?: PageBookmark[] };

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
    discovery: { ...previous.discovery, total: page.discovery.total ?? previous.discovery?.total ?? products.size, after: page.discovery.after },
  };
}

export function useDiscoveryPage(
  initial: CatalogData | null, key: string, useInitial: boolean, limit: number, refresh?: number,
  prepared?: PreparedPage, resume?: PageBookmark,
) {
  // A → B → A may happen before B's debounce finishes. Never bring back a
  // previous A result or a failed request just because its filters match.
  const request = useMemo(() => ({ key, refresh, resume }), [key, refresh, resume]);
  const [loaded, setLoaded] = useState<(PageState & { request: typeof request }) | null>(null);
  const enabled = initial?.source === 'database';
  const state = loaded?.request === request ? loaded : null;
  // Bind the prepaid page to one filter transition. Returning A→B→A
  // cannot reuse a settled result, even for the same search term.
  const [seed, setSeed] = useState({ prepared, request });
  if (seed.prepared !== prepared) setSeed({ prepared, request });
  const first = seed.request === request && prepared?.key === key ? prepared.data : null;
  const data = state?.data ?? first ?? (!resume && (useInitial || !enabled) ? initial : null);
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
        const after = data?.discovery?.after ?? resume?.after;
        if (data && after && Number.isFinite(data.discovery?.total)) filters.skipTotal = true;
        const next = await sharePublicRead(`page:${JSON.stringify([key, after, refresh])}`, signal, shared =>
          requestDiscoveryPage(filters, after, shared));
        if (signal.aborted) return;
        const bookmarks = state?.bookmarks ?? [];
        const start = data?.products.length ?? 0;
        setLoaded({ request, data: appendPage(data, next),
          bookmarks: after ? [...bookmarks, { key, after, start }] : bookmarks });
      } catch {
        if (!signal.aborted) setLoaded({ request, data, error: true, bookmarks: state?.bookmarks });
      }
    }, data ? 0 : 120);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [data, key, refresh, request, needsPage, resume, state]);

  return { data, error, bookmarks: state?.bookmarks, loading: needsPage, retry: () => {
    if (state?.error) setLoaded(current => current === state ? { ...state, error: false } : current);
  } };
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
