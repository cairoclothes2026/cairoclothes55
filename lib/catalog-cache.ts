import type { CatalogData } from './catalog';

type Revision = () => Promise<string | null>;

// Only gate the optional freshness probe. During an outage each admitted caller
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

// These limits are per isolate, including revision and Cache API outages.
const readers = new Map<string, number>();
let activeReads = 0;

export class CatalogBusyError extends Error {
  readonly retryAfter = 2;
  constructor() { super('catalog_busy'); }
}

async function boundedRead(scope: string, read: () => Promise<CatalogData>) {
  const count = readers.get(scope) ?? 0;
  if (activeReads >= 32 || count >= 4) throw new CatalogBusyError();
  readers.set(scope, count + 1);
  activeReads++;
  try { return await read(); }
  finally {
    activeReads--;
    const remaining = (readers.get(scope) ?? 1) - 1;
    if (remaining) readers.set(scope, remaining);
    else readers.delete(scope);
  }
}

async function joinFill(pending: Promise<string | null>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CatalogBusyError()), 8000);
    })]);
  }
  finally { clearTimeout(timer); }
}

// Only public, anonymous Supabase reads use this cache. Never reuse data if
// the live revision is unavailable, or a read fell back to a partial result.
export async function readVersionedCatalog(
  scope: string, revision: Revision, read: () => Promise<CatalogData>,
  healthy: () => boolean, storage: CacheStorage | undefined,
  origin: string, defer: (job: Promise<void>) => void,
): Promise<CatalogData> {
  if (!storage || !origin.startsWith('https://') || !scope || scope.length > 160) return boundedRead(scope, read);
  let cache: Cache, url: string, version: string;
  try {
    const stamp = await revision();
    if (!stamp || !/^[a-f0-9]{32}$/.test(stamp)) return boundedRead(scope, read);
    version = stamp;
    url = origin + '/_edge/catalog/' + stamp + '/' + encodeURIComponent(scope);
    cache = await storage.open('cc-anonymous-catalog-v1');
    const hit = await cache.match(url);
    if (hit?.status === 200 && hit.headers.get('X-CC-Revision') === stamp) {
      const data = await hit.json();
      if (data?.source === 'database' && Array.isArray(data.products)
        && Array.isArray(data.stores) && Array.isArray(data.areas)) return data;
    }
  } catch { return boundedRead(scope, read); }
  let active = fills.get(storage);
  if (!active) { active = new Map(); fills.set(storage,active); }
  const current = active.get(url);
  if (current) {
    const json = await joinFill(current);
    if (json) return JSON.parse(json) as CatalogData;
    return boundedRead(scope, read);
  }
  if (active.size >= 64) return boundedRead(scope, read);
  let resolveFill!: (json: string | null) => void;
  const pending = new Promise<string | null>(resolve => { resolveFill = resolve; });
  active.set(url,pending);
  // A second wave can arrive after the first response but before cache.put.
  // Hold only the validated public JSON, under the original revision key.
  const release = () => {
    if (active.get(url) === pending) active.delete(url);
  };
  let writing = false;
  try {
    const result = await boundedRead(scope, read);
    const json = publicSnapshot(result,scope,healthy());
    resolveFill(json);
    if (json) {
      const timeout = setTimeout(release, 8000);
      const write = (async () => {
        if (await revision() !== version) return;
        await cache.put(url, new Response(json, { headers: {
          'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900', 'X-CC-Revision': version,
        } }));
      })().catch(() => { /* Cache writes do not affect availability. */ })
        .finally(() => { clearTimeout(timeout); release(); });
      try {
        defer(write);
        writing = true;
      } catch { /* A closed request context must not fail this read. */ }
    }
    return result;
  } finally {
    resolveFill(null);
    if (!writing) release();
  }
}

function publicSnapshot(result: CatalogData, scope: string, healthy: boolean) {
  // A successful search with no matches is still a complete page. A keyed
  // empty response becomes obsolete on the next product or shop revision.
  const emptySearch = scope.startsWith('paged:discovery-v1:') && result.discovery?.total === 0;
  const areaList = scope === 'catalog:areas' && result.areas.length > 0;
  if (!healthy || result.source !== 'database' || result.products.length > 500 || result.stores.length > 500 ||
    (!result.products.length && !areaList && !emptySearch && !(scope.startsWith('paged:') && result.stores.length) && !/^(catalog:(all|discovery|discovery-v2)|category:(men|women|kids))$/.test(scope))) return null;
  const json = JSON.stringify(result);
  return new TextEncoder().encode(json).byteLength <= 524288 ? json : null;
}
