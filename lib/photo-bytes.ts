import { matchesImageContent } from '@/lib/image-content';
import { productImageMaxBytes } from '@/lib/product-image';
import { SITE_ORIGIN } from '@/lib/site-seo';

type PhotoCache = { cache: Cache; key: string };
type Result = { photo: Blob | null; type: string; tag: string | null } | { error: number };

// Cache validated bytes only. Every request must first resolve the current
// store, image URL and revision through the anonymous publication check.
export async function photoCache(photo: { id: string; storeId: string; image: string; updatedAt: string }): Promise<PhotoCache | undefined> {
  if (!photo.updatedAt || !SITE_ORIGIN?.startsWith('https://') || typeof caches === 'undefined') return;
  try {
    const input = JSON.stringify([photo.storeId, photo.id, photo.image]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    return { cache: await caches.open('cc-published-photos-v1'), key: `${SITE_ORIGIN}/_edge/photos/${hash}` };
  } catch {
    return undefined;
  }
}

function photoType(res: Response) {
  const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const length = res.headers.get('content-length');
  if (res.status !== 200 || !/^image\/(jpeg|png|webp)$/.test(mime)
    || (length !== null && (!/^\d+$/.test(length) || Number(length) < 1 || Number(length) > productImageMaxBytes))) return;
  return mime;
}

async function readPhoto(res: Response, type: string) {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const parts: BlobPart[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > productImageMaxBytes) {
      // A cloned cache stream can wait for its other branch on cancellation.
      void reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value.slice());
  }
  const length = res.headers.get('content-length');
  if (length !== null && size !== Number(length)) return null;
  const photo = new Blob(parts, { type });
  return await matchesImageContent(photo) ? photo : null;
}

export async function cachedPhoto({ cache, key }: PhotoCache) {
  try {
    const res = await cache.match(key);
    if (!res) return;
    const type = photoType(res);
    if (!type || res.headers.get('X-CC-Photo-Key') !== key) {
      void res.body?.cancel().catch(() => {});
      return;
    }
    const photo = await readPhoto(res, type);
    const tag = res.headers.get('X-CC-Grid-Tag');
    // Entries predating the grid validator may have no tag.
    const etag = tag && /^W\/"cc-grid-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"$/.test(tag) ? tag : null;
    if (photo) return { photo, etag };
  } catch {
    // A cache error must go back through storage validation.
    return undefined;
  }
}

async function cachePhoto({ cache, key }: PhotoCache, photo: Blob, tag: string) {
  try {
    await cache.put(key, new Response(photo, { headers: {
      'Content-Type': photo.type, 'Cache-Control': 'public, max-age=3600',
      'X-CC-Photo-Key': key, 'X-CC-Grid-Tag': tag,
    } }));
  } catch {
    // A failed cache write does not invalidate the already verified bytes.
  }
}

// Every upload gets a new UUID object name. Never key the bytes by price or stock.
// Share immutable data only, never a Response stream, across authorized callers.
const downloads = new Map<string, Promise<Result>>();

export function downloadPhoto(image: string, method: 'GET' | 'HEAD', entry?: PhotoCache): Promise<Result> {
  const key = method + ':' + image;
  const pending = downloads.get(key);
  if (pending) return pending;
  if (downloads.size >= 16) return Promise.resolve({ error: 503 });
  const job = fetchBytes(image, method, entry).finally(() => downloads.delete(key));
  downloads.set(key, job);
  return job;
}

async function fetchBytes(image: string, method: 'GET' | 'HEAD', entry?: PhotoCache): Promise<Result> {
  const response = await fetch(image, {
    method, credentials: 'omit', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8_000),
  });
  const type = photoType(response);
  if (!type) {
    await response.body?.cancel();
    return { error: response.status === 404 ? 404 : 502 };
  }
  if (method === 'HEAD') return { type, photo: null, tag: null };
  const photo = await readPhoto(response, type);
  if (!photo) return { error: 502 };
  const tag = entry ? `W/"cc-grid-${crypto.randomUUID()}"` : null;
  if (entry && tag) await cachePhoto(entry, photo, tag);
  return { type, photo, tag };
}
