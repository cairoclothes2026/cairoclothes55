import { readDiscoveryPage, type DiscoveryFilters } from '@/lib/catalog-reader';
import { publicRead } from '@/lib/catalog-server';
import { isPriceOrder, MAX_COMPARE, MAX_PRICE, normalize } from '@/lib/discovery-state';
import { attributeKeys } from '@/lib/garment-attributes';

const headers = { 'Cache-Control': 'private, no-store' };
const limit = 64 * 1024; // Includes the list of nearby store IDs, never device coordinates.
const keys = ['columns', 'order', 'query', 'category', 'area', 'size', 'onlyAvailable',
  'maxPrice', 'attributes', 'nearby', 'ids', 'metadata', 'skipTotal'] as const satisfies readonly (keyof DiscoveryFilters)[];

function fields(value: unknown, allowed: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key));
}

function text(value: unknown, size: number) {
  return typeof value === 'string' && Array.from(value).length <= size && !value.includes('\0') && value.isWellFormed();
}

function uuid(value: unknown) {
  return typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

function validFilters(f: unknown): f is DiscoveryFilters {
  if (!fields(f, keys)) return false;
  if (f.ids !== undefined) {
    // Comparison is a single batch of explicit public IDs, independent of the active search.
    return Object.keys(f).length === 1 && Array.isArray(f.ids) && f.ids.length >= 1 &&
      f.ids.length <= MAX_COMPARE && f.ids.every(uuid);
  }
  return (f.columns === undefined || (typeof f.columns === 'number' && Number.isInteger(f.columns) && f.columns >= 1 && f.columns <= 5)) &&
    (f.order === undefined || isPriceOrder(f.order)) &&
    (f.query === undefined || (text(f.query, 4096) && typeof f.query === 'string' && Array.from(normalize(f.query)).length <= 500)) &&
    (f.category == null || f.category === 'men' || f.category === 'women' || f.category === 'kids') &&
    (f.area === undefined || text(f.area, 100)) &&
    (f.size === undefined || text(f.size, 64)) &&
    (f.onlyAvailable === undefined || typeof f.onlyAvailable === 'boolean') &&
    (f.maxPrice === undefined || (typeof f.maxPrice === 'number' && Number.isFinite(f.maxPrice) && f.maxPrice >= 0 && f.maxPrice <= MAX_PRICE)) &&
    (f.attributes === undefined || (fields(f.attributes, attributeKeys) && Object.values(f.attributes).every(v => text(v, 100)))) &&
    (f.nearby === undefined || (Array.isArray(f.nearby) && f.nearby.every(uuid))) &&
    (f.skipTotal === undefined || typeof f.skipTotal === 'boolean') &&
    (f.metadata === undefined || typeof f.metadata === 'boolean');
}

// Preserve PostgreSQL's signed decimal price and microsecond timestamp strings verbatim.
function cursor(value: unknown): value is (string | number)[] {
  if (!Array.isArray(value) || value.length !== 6) return false;
  const [bucket, band, lane, amount, stamp, id] = value;
  return [0, 2, 3].includes(bucket) && Number.isSafeInteger(band) && band >= 0 &&
    [0, 1, 2, 3].includes(lane) && [amount, stamp].every(v =>
      (typeof v === 'string' || typeof v === 'number') && /^-?\d{1,16}(?:\.\d{1,16})?$/.test(String(v))) && uuid(id);
}

const oversized = Symbol('oversized');
async function payload(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > limit) return oversized;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => {});
  }, 5000);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (expired) return null;
      if (done) break;
      if (offset + value.byteLength > limit) {
        void reader.cancel().catch(() => {});
        return oversized;
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const error = (status: number, code = 'invalid_request') => Response.json({ error: code }, {
    status, headers: status === 503 ? { ...headers, 'Retry-After': '2' } : headers,
  });
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    return error(403, 'invalid_origin');
  }
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return error(415, 'unsupported_media_type');
  }
  if (url.search) return error(400);
  const body = await payload(request);
  if (body === oversized) return error(413, 'too_large');
  if (!fields(body, ['filters', 'after']) || !validFilters(body.filters)) return error(400);
  const { filters, after } = body;
  if (filters.skipTotal && !after) return error(400);
  if (after !== undefined && (filters.ids || !cursor(after))) return error(400);

  // Keep raw search terms and store lists out of cache URLs, even for long requests.
  // Fixed property order lets equivalent JSON objects share the same revision-checked page.
  const input = JSON.stringify([filters, after], [...keys, ...attributeKeys]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const page = await publicRead('paged:discovery-v1:' + key, db => readDiscoveryPage(db, filters, after));
  if (page?.source !== 'database' || !page.discovery) return error(503, 'service_unavailable');
  return Response.json(page, { headers });
}
