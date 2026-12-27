import { NextResponse, type NextRequest } from 'next/server';
import { parseMapLocation } from '@/lib/map-location';
import { resolvePin } from '@/lib/map-pin';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { limitStoreEdits, readStoreForm } from '@/lib/store-request';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  }

  const payload = await readStoreForm(request);
  if (payload instanceof Response) return payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  const body = payload as { store_id?: unknown; location_url?: unknown; previous_location_url?: unknown };
  const storeId = typeof body.store_id === 'string' ? body.store_id : '';
  const locationUrl = parseMapLocation(body.location_url);
  const expected = body.previous_location_url;
  if (!uuidPattern.test(storeId) || locationUrl === false ||
      (expected !== null && (typeof expected !== 'string' || expected.length > 1000))) {
    return NextResponse.json({ error: 'invalid_location' }, { status: 400 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'authentication_required' }, { status: 401 });
    const limited = limitStoreEdits(user.id);
    if (limited) return limited;

    const { data: membership, error: membershipError } = await supabase
      .from('store_members')
      .select('member_role')
      .eq('store_id', storeId)
      .eq('profile_id', user.id)
      .maybeSingle();
    if (membershipError) return NextResponse.json({ error: 'membership_unavailable' }, { status: 503 });
    if (!membership || !['owner', 'manager'].includes(membership.member_role)) {
      return NextResponse.json({ error: 'store_access_denied' }, { status: 403 });
    }

    const conflict = () => NextResponse.json({error:'location_changed'},{status:409});
    const {data: previous, error: readError} = await supabase.from('stores')
      .select('location_url,latitude,longitude,updated_at').eq('id',storeId).maybeSingle();
    if (readError) return NextResponse.json({error:'location_not_saved'},{status:503});
    if (!previous || previous.location_url !== expected) return conflict();
    const coords = await resolvePin(locationUrl);
    // Keep a known pin for an unchanged place ID. Never reuse it on another link.
    const pin = coords ?? (previous.location_url === locationUrl && locationUrl ? previous : null);
    const update = supabase.from('stores').update({
      location_url: locationUrl, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null,
    }).eq('id', storeId).eq('updated_at',previous.updated_at);
    const { data: saved, error: updateError } = await (expected === null
      ? update.is('location_url', null) : update.eq('location_url', expected))
      .select('id,location_url,latitude,longitude').maybeSingle();
    if (updateError) return NextResponse.json({ error: 'location_not_saved' }, { status: 503 });
    if (!saved || saved.id !== storeId) return conflict();
    return NextResponse.json(saved);
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}
