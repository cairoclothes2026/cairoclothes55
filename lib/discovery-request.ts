import type { CatalogData } from './catalog';
import type { DiscoveryFilters } from './catalog-reader';

// Keep searches out of URLs and avoid forwarding account sessions to the public reader.
export async function requestDiscoveryPage(
  filters: DiscoveryFilters, after?: (string | number)[], signal?: AbortSignal,
): Promise<CatalogData> {
  const timeout = AbortSignal.timeout(18000);
  const response = await fetch('/api/catalog/page', {
    method: 'POST', credentials: 'omit', mode: 'same-origin', redirect: 'error',
    referrerPolicy: 'origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters, after }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error('discovery_unavailable');
  const page = await response.json();
  if (page?.source !== 'database' || !page.discovery || !Array.isArray(page.products) || page.products.length > 20
    || !Array.isArray(page.stores) || !Array.isArray(page.areas)
    || (!(filters.skipTotal && after && page.discovery.total === null)
      && (!Number.isSafeInteger(page.discovery.total) || page.discovery.total < 0))) throw new Error('invalid_discovery_page');
  return page;
}
