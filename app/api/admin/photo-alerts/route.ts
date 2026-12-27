import { NextResponse } from 'next/server';
import { hasAdminSession } from '@/lib/admin-session';
import { createSupabaseServerClient } from '@/lib/supabase-server';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

async function authorize(retry: boolean) {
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
    // A read marker cannot authorize a retry. Do not report any local enqueue.
    if (retry) {
      return new NextResponse(null, { status: 204, headers: { ...privateHeaders, 'x-cc-photo-alerts': 'retry' } });
    }
    return NextResponse.json({ alerts: [] }, {
      headers: { ...privateHeaders, 'x-cc-photo-alerts': 'allowed' },
    });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503, headers: privateHeaders });
  }
}

export async function GET() {
  return authorize(false);
}

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== new URL(request.url).origin || (site && site !== 'same-origin')) {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403, headers: privateHeaders });
  }
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return NextResponse.json({ error: 'unsupported_media_type' }, { status: 415, headers: privateHeaders });
  }
  // No request body is needed. Only pending records from the private KV can be retried.
  return authorize(true);
}
