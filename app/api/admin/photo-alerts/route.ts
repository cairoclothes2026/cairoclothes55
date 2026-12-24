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
