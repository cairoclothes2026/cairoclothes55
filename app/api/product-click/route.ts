import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { readStoreForm } from '@/lib/store-request';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return new NextResponse(null, { status: 403 });
  const payload = await readStoreForm(request, 1024);
  if (payload instanceof Response) return payload;
  const data = payload as { id?: unknown; event?: unknown } | null;
  if (typeof data?.id !== 'string' || !uuid.test(data.id)
    || (data.event !== undefined && (typeof data.event !== 'string' || !uuid.test(data.event)))) {
    return new NextResponse(null, { status: 400 });
  }
  const key = process.env.CATALOG_CLICK_KEY;
  const ip = request.headers.get('cf-connecting-ip');
  if (!key || !ip) return new NextResponse(null, { status: 503 });
  const date = new Date().toISOString().slice(0, 10);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key}|${date}|${ip}`));
  const visitor = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const db = await createSupabaseServerClient();
  const { data: status, error } = await db.rpc('record_catalog_click', {
    p_key: key, p_visitor: visitor, p_event: data.event ?? crypto.randomUUID(), p_product: data.id,
  });
  const code = !error && [204, 400, 404, 429].includes(status) ? status : 503;
  // A 204 accepts a click, including an idempotent repeat. It does not
  // assert that the database created a second view.
  return new NextResponse(null, {
    status: code,
    headers: code === 429 ? { 'Retry-After': String(60 - new Date().getUTCSeconds()) } : undefined,
  });
}
