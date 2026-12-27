import { createClient } from '@supabase/supabase-js';
import { filterDemoProducts } from '@/lib/demo-filter';
import { cachedPhoto, downloadPhoto, photoCache } from '@/lib/photo-bytes';
import { isProductImageId, storageImageUrl } from '@/lib/product-image-path';

type Context = { params: Promise<{ id: string }> };
type Photo = { id: string; store_id: string; images: string[]; updated_at: string };

const cache = 'private, no-store';
const fail = (status: number, missing = false) => new Response(null, { status, headers: {
  'Cache-Control': cache, ...(status === 503 ? { 'Retry-After': '2' } : {}), ...(missing ? { 'X-CC-Photo-State': 'missing' } : {}),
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
    const result = await downloadPhoto(published.image, method, entry);
    if ('error' in result) return fail(result.error, result.error === 404);
    return respond(result.type, entry ? 'miss' : 'bypass', result.photo, result.tag);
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
