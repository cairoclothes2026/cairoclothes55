import { createClient } from '@supabase/supabase-js';
import { filterDemoProducts } from '@/lib/demo-filter';
import { matchesImageContent } from '@/lib/image-content';
import { productImageMaxBytes } from '@/lib/product-image';
import { isProductImageId, storageImageUrl } from '@/lib/product-image-path';
import { SITE_ORIGIN } from '@/lib/site-seo';

type Context = { params: Promise<{ id: string }> };
type Photo = { id: string; store_id: string; images: string[]; updated_at: string };
type PhotoCache = { cache: Cache; key: string };

const cache = 'private, no-store';
const fail = (status: number, missing = false) => new Response(null, { status, headers: {
  'Cache-Control': cache, ...(missing ? { 'X-CC-Photo-State': 'missing' } : {}),
} });

// Anonymous RLS only, even for signed-in managers. One narrow query avoids
// loading the entire catalog or a store's contact details for each image.
async function publishedPhoto(id: string, slot: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return fail(503);
  const db = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    db: { timeout: 8_000 },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'manual', cache: 'no-store' }) },
  });
  const { data, error } = await db.from('products')
    .select('id,store_id,images,updated_at,stores!inner(status)')
    .eq('id', id).eq('active', true).eq('stores.status', 'active').maybeSingle<Photo>();
  if (error) return fail(503);
  if (!data || data.id !== id || !data.store_id || !filterDemoProducts([data]).length) return fail(404);
  // Only a visible listing may signal a broken storage reference. A hidden
  // listing or a gallery shortened since the probe started is a normal 404.
  const count = Math.min(data.images?.length ?? 0, 20);
  if (slot > 0 && slot >= count) return fail(404);
  const image = storageImageUrl(data.images?.[slot], data.store_id);
  return image ? { id, storeId: data.store_id, image, updatedAt: data.updated_at, count } : fail(404, true);
}

// Cache validated bytes only. Every request must first resolve the current
// store, image URL and revision through the anonymous publication check.
async function photoCache(photo: { id: string; storeId: string; image: string; updatedAt: string }): Promise<PhotoCache | undefined> {
  if (!photo.updatedAt || !SITE_ORIGIN?.startsWith('https://') || typeof caches === 'undefined') return;
  try {
    const input = JSON.stringify([photo.storeId, photo.id, photo.image, photo.updatedAt]);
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

async function cachedPhoto({ cache, key }: PhotoCache) {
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

async function serve(ctx: Context, method: 'GET' | 'HEAD', slot = 0) {
  const start = Date.now();
  const { id } = await ctx.params;
  if (!isProductImageId(id)) return fail(404);
  let count = 0;
  function respond(type: string, state: 'hit' | 'miss' | 'bypass', photo: Blob | null, tag?: string | null) {
    return new Response(method === 'HEAD' ? null : photo, { headers: {
      'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff',
      'Server-Timing': `image;desc="${state}";dur=${Date.now() - start}`,
      ...(count > 1 ? { 'X-CC-Photo-Count': String(count) } : {}),
      ...(tag ? { ETag: tag } : {}),
    } });
  }
  try {
    const published = await publishedPhoto(id, slot);
    if (published instanceof Response) return published;
    count = published.count;
    const entry = await photoCache(published);
    const hit = entry && await cachedPhoto(entry);
    if (hit) return respond(hit.photo.type, 'hit', hit.photo, hit.etag);
    // Public storage responds with X-Robots-Tag: none. Serve only validated
    // bytes under our own URL, with no upstream cookies or forwarded headers.
    const res = await fetch(published.image, {
      method, credentials: 'omit', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8_000),
    });
    const mime = photoType(res);
    if (!mime) {
      await res.body?.cancel();
      return res.status === 404 ? fail(404, true) : fail(502);
    }
    const state = entry ? 'miss' : 'bypass';
    if (method === 'HEAD') return respond(mime, state, null);
    const photo = await readPhoto(res, mime);
    if (!photo) return fail(502);
    const tag = entry ? `W/"cc-grid-${crypto.randomUUID()}"` : null;
    if (entry && tag) await cachePhoto(entry, photo, tag);
    return respond(mime, state, photo, tag);
  } catch {
    return fail(502);
  }
}

export function GET(_request: Request, ctx: Context) {
  return serve(ctx, 'GET');
}

export function HEAD(request: Request, ctx: Context) {
  // Optional metadata-only check, never accept a storage path from callers.
  const slot = new URL(request.url).searchParams.get('slot') ?? '0';
  return /^(?:\d|1\d)$/.test(slot) ? serve(ctx, 'HEAD', Number(slot)) : fail(404);
}
