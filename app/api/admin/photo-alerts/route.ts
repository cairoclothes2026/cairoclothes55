import { NextResponse } from 'next/server';
import { hasAdminSession } from '@/lib/admin-session';
import { createSupabaseServerClient } from '@/lib/supabase-server';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: 'authentication_required' }, { status: 401, headers: privateHeaders });
    }
    if (!await hasAdminSession(supabase)) {
      return NextResponse.json({ error: 'admin_required' }, { status: 403, headers: privateHeaders });
    }
    // The deployment wrapper fills this response from its private KV binding.
    // Local development without that wrapper has no alert store.
    return NextResponse.json({ alerts: [] }, {
      headers: { ...privateHeaders, 'x-cc-photo-alerts': 'allowed' },
    });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503, headers: privateHeaders });
  }
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin
      || request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403, headers: privateHeaders });
  }
  const access = await GET();
  if (!access.ok) return access;
  const body = await request.json().catch(() => null);
  if (typeof body?.productId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.productId)
      || typeof body.failedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(body.failedAt)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400, headers: privateHeaders });
  }
  // This internal marker never reports a successful retry in development.
  // The deployment wrapper must first match the private failure record.
  return NextResponse.json({ productId: body.productId, failedAt: body.failedAt }, {
    status: 503, headers: { ...privateHeaders, 'x-cc-photo-alerts': 'recheck' },
  });
}
