import type { CatalogData } from './catalog';

type Revision = () => Promise<string | null>;

// Only gate the optional freshness probe. During an outage every caller
// still reads the current public rows. No stale catalog or user data is kept.
export function revisionCircuit(now = Date.now) {
  let failures = 0, retryAt = 0, generation = 0, probing = false;
  return async (read: Revision) => {
    if (probing || now() < retryAt) return null;
    const token = generation;
    if (retryAt) probing = true;
    let value: string | null;
    try { value = await read(); } catch { value = null; }
    if (generation !== token) return null;
    probing = false;
    if (value && /^[a-f0-9]{32}$/.test(value)) {
      failures = retryAt = 0;
      return value;
    }
    if (++failures >= 3) {
      generation++;
      retryAt = now() + 15000;
    }
    return null;
  };
}

// Share only serialized public data, and only after each request has checked
// its own revision. Never share a Response, request context, stream or client.
const fills = new WeakMap<CacheStorage, Map<string, Promise<string | null>>>();

async function joinFill(pending: Promise<string | null>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), 250);
    })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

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
  let active = fills.get(storage);
  if (!active) { active = new Map(); fills.set(storage,active); }
  const current = active.get(url);
  if (current) {
    const json = await joinFill(current);
    if (json) return JSON.parse(json) as CatalogData;
    return read();
  }
  if (active.size >= 64) return read();
  let resolveFill!: (json: string | null) => void;
  const pending = new Promise<string | null>(resolve => { resolveFill = resolve; });
  active.set(url,pending);
  try {
    const result = await read();
    const json = publicSnapshot(result,scope,healthy());
    resolveFill(json);
    if (json) {
      defer((async () => {
        if (await revision() !== version) return;
        await cache.put(url, new Response(json, { headers: {
          'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900', 'X-CC-Revision': version,
        } }));
      })().catch(() => { /* Cache writes do not affect availability. */ }));
    }
    return result;
  } finally {
    resolveFill(null);
    active.delete(url);
  }
}

function publicSnapshot(result: CatalogData, scope: string, healthy: boolean) {
  const areaList = scope === 'catalog:areas' && result.areas.length > 0;
  if (!healthy || result.source !== 'database' || result.products.length > 500 || result.stores.length > 500 ||
    (!result.products.length && !areaList && !(scope.startsWith('paged:') && result.stores.length) && !/^(catalog:(all|discovery)|category:(men|women|kids))$/.test(scope))) return null;
  const json = JSON.stringify(result);
  return new TextEncoder().encode(json).byteLength <= 524288 ? json : null;
}
