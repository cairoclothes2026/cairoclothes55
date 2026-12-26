import type { CatalogData } from './catalog';

type Revision = () => Promise<string | null>;

// Only public, anonymous Supabase reads use this cache. Never reuse data if
// the live revision is unavailable, or a read fell back to a partial result.
export async function readVersionedCatalog(
  scope: string, revision: Revision, read: () => Promise<CatalogData>,
  healthy: () => boolean, storage: CacheStorage | undefined,
  origin: string, defer: (job: Promise<void>) => void,
): Promise<CatalogData> {
  if (!storage || !origin.startsWith('https://') || !scope || scope.length > 160) return read();
  let cache: Cache, url: string, version: string;
  try {
    const stamp = await revision();
    if (!stamp || !/^[a-f0-9]{32}$/.test(stamp)) return read();
    version = stamp;
    url = origin + '/_edge/catalog/' + stamp + '/' + encodeURIComponent(scope);
    cache = await storage.open('cc-anonymous-catalog-v1');
    const hit = await cache.match(url);
    if (hit?.status === 200 && hit.headers.get('X-CC-Revision') === stamp) {
      const data = await hit.json();
      if (data?.source === 'database' && Array.isArray(data.products)
        && Array.isArray(data.stores) && Array.isArray(data.areas)) return data;
    }
  } catch { return read(); }
  const result = await read();
  const areaList = scope === 'catalog:areas' && result.areas.length > 0;
  if (!healthy() || result.source !== 'database' || result.products.length > 500 || result.stores.length > 500 ||
    (!result.products.length && !areaList && !(scope.startsWith('paged:') && result.stores.length) && !/^(catalog:(all|discovery)|category:(men|women|kids))$/.test(scope))) return result;
  const json = JSON.stringify(result);
  if (new TextEncoder().encode(json).byteLength <= 524288) {
    defer((async () => {
      if (await revision() !== version) return;
      await cache.put(url, new Response(json, { headers: {
        'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900', 'X-CC-Revision': version,
      } }));
    })().catch(() => { /* Cache writes do not affect availability. */ }));
  }
  return result;
}
