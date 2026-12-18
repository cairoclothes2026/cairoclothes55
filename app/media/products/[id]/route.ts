import { createClient } from '@supabase/supabase-js';
import { filterDemoProducts } from '@/lib/demo-filter';
import { matchesImageContent } from '@/lib/image-content';
import { productImageMaxBytes } from '@/lib/product-image';
import { isProductImageId, productImagePath } from '@/lib/product-image-path';

type Context = { params: Promise<{ id: string }> };
type Photo = { id: string; store_id: string; images: string[] };

const cache = 'private, no-store';
const fail = (status: number) => new Response(null, { status, headers: { 'Cache-Control': cache } });

// Anonymous RLS only, even for signed-in managers. One narrow query avoids
// loading the entire catalog or a store's contact details for each image.
async function publishedPhoto(id: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return fail(503);
  const db = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    db: { timeout: 8_000 },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'manual', cache: 'no-store' }) },
  });
  const { data, error } = await db.from('products')
    .select('id,store_id,images,stores!inner(status)')
    .eq('id', id).eq('active', true).eq('stores.status', 'active').maybeSingle<Photo>();
  if (error) return fail(503);
  const image = data?.images?.[0];
  if (!data || data.id !== id || !data.store_id || !filterDemoProducts([data]).length || !image
    || !productImagePath(id, image, data.store_id)) return fail(404);
  return image;
}

async function readPhoto(body: ReadableStream<Uint8Array>, type: string) {
  const reader = body.getReader();
  const parts: BlobPart[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts, { type });
    size += value.byteLength;
    if (size > productImageMaxBytes) {
      await reader.cancel();
      return null;
    }
    parts.push(value.slice());
  }
}

async function serve(ctx: Context, method: 'GET' | 'HEAD') {
  const { id } = await ctx.params;
  if (!isProductImageId(id)) return fail(404);
  try {
    const image = await publishedPhoto(id);
    if (typeof image !== 'string') return image;
    // Public storage responds with X-Robots-Tag: none. Serve only validated
    // bytes under our own URL, with no upstream cookies or forwarded headers.
    const res = await fetch(image, {
      method, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8_000),
    });
    const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const length = res.headers.get('content-length');
    if (res.status !== 200 || !/^image\/(jpeg|png|webp)$/.test(mime)
      || (length !== null && (!/^\d+$/.test(length) || Number(length) < 1 || Number(length) > productImageMaxBytes))) {
      await res.body?.cancel();
      return fail(res.status === 404 ? 404 : 502);
    }
    const headers = { 'Content-Type': mime, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' };
    if (method === 'HEAD') return new Response(null, { headers });
    if (!res.body) return fail(502);
    const photo = await readPhoto(res.body, mime);
    if (!photo || (length && photo.size !== Number(length)) || !await matchesImageContent(photo)) return fail(502);
    return new Response(photo, { headers });
  } catch {
    return fail(502);
  }
}

export function GET(_request: Request, ctx: Context) {
  return serve(ctx, 'GET');
}

export function HEAD(_request: Request, ctx: Context) {
  return serve(ctx, 'HEAD');
}
