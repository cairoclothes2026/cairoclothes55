import { resolvePin } from '@/lib/map-pin';
import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { limitApplications, readStoreForm } from '@/lib/store-request';
import { storeContactNumber } from '@/lib/whatsapp';
import { parseMapLocation } from '@/lib/map-location';
import { applicationIdPattern } from '@/lib/store-application-intent';
import { notifyApplication } from '@/lib/store-notification';

type StoreApplication = {
  request_id?: unknown;
  name_ar?: unknown;
  name_en?: unknown;
  area_id?: unknown;
  phone?: unknown;
  contact_name?: unknown;
  address_ar?: unknown;
  address_en?: unknown;
  location_url?: unknown;
  description_ar?: unknown;
  description_en?: unknown;
  consent?: unknown;
};

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function slugBase(value: string) {
  // The RPC permits 80 characters including the separator and 32 UUID digits.
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 47).replace(/^-|-$/g, '');
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ error: 'invalid_origin' }, { status: 403 });
  }
  const payload = await readStoreForm(request);
  if (payload instanceof Response) return payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  const body = payload as StoreApplication;
  const requestId = cleanText(body.request_id).toLowerCase();
  if (!applicationIdPattern.test(requestId)) {
    return NextResponse.json({ error: 'refresh_required' }, { status: 400 });
  }

  const nameAr = cleanText(body.name_ar);
  const nameEn = cleanText(body.name_en);
  const areaId = cleanText(body.area_id);
  const phone = storeContactNumber(cleanText(body.phone));
  const contactName = cleanText(body.contact_name);
  const addressAr = cleanText(body.address_ar);
  const addressEn = cleanText(body.address_en);
  const locationUrl = parseMapLocation(body.location_url ?? '');
  const descriptionAr = cleanText(body.description_ar);
  const descriptionEn = cleanText(body.description_en);

  if (!nameAr || !nameEn || !areaId || !cleanText(body.phone) || !contactName || !addressAr || !addressEn || body.consent !== true
    || nameAr.length > 120 || nameEn.length > 120 || areaId.length > 80 || contactName.length > 120
    || addressAr.length > 240 || addressEn.length > 240 || descriptionAr.length > 500 || descriptionEn.length > 500 || locationUrl === false) {
    return NextResponse.json({ error: 'required_fields_missing' }, { status: 400 });
  }
  if (!phone) return NextResponse.json({ error: 'invalid_phone' }, { status: 400 });

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'authentication_required' }, { status: 401 });
    const limited = limitApplications(user.id);
    if (limited) return limited;

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('account_type')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) return NextResponse.json({ error: 'account_type_unavailable' }, { status: 503 });
    if (profile?.account_type !== 'merchant') return NextResponse.json({ error: 'account_type_conflict' }, { status: 403 });

    const { data: area, error: areaError } = await supabase.from('areas').select('id').eq('id', areaId).eq('active', true).maybeSingle();
    if (areaError || !area) return NextResponse.json({ error: 'invalid_area' }, { status: 400 });

    const nameSlug = slugBase(nameEn) || 'cairo-store';
    const slug = `${nameSlug}-${requestId.replaceAll('-', '')}`;
    const { data, error } = await supabase.rpc('submit_store_application', {
      p_slug: slug,
      p_name_ar: nameAr,
      p_name_en: nameEn,
      p_area_id: areaId,
      p_address_ar: addressAr,
      p_address_en: addressEn,
      p_contact_name: contactName,
      p_phone: phone,
      p_description_ar: descriptionAr,
      p_description_en: descriptionEn,
      p_consent: true,
    });

    let application = data;
    let previousLocation: string | null = null;
    if (error) {
      // stores.slug is unique. The tenth pending insert can also trip the
      // pending cap on replay, before PostgreSQL checks slug uniqueness.
      if (error.code !== '23505' && !(error.code === '23514' && error.message === 'application_unavailable')) {
        return NextResponse.json({ error: 'application_not_saved' }, { status: 400 });
      }
      const { data: prior, error: readError } = await supabase.from('stores')
        .select('id,slug,status,location_url,name_ar,name_en,area_id,address_ar,address_en,phone,description_ar,description_en,store_members!inner(profile_id,member_role)')
        .eq('slug', slug).eq('store_members.profile_id', user.id).eq('store_members.member_role', 'owner').maybeSingle();
      if (readError) return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
      if (!prior || prior.name_ar !== nameAr || prior.name_en !== nameEn || prior.area_id !== areaId ||
        prior.address_ar !== addressAr || prior.address_en !== addressEn || prior.phone !== phone ||
        prior.description_ar !== (descriptionAr || null) || prior.description_en !== (descriptionEn || null)) {
        return NextResponse.json({ error: 'application_not_saved' }, { status: 409 });
      }
      application = { id: prior.id, slug: prior.slug, status: prior.status };
      previousLocation = prior.location_url;
    }
    if (!application?.id || application.slug !== slug) {
      return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
    }

    let locationSaved = !locationUrl || previousLocation === locationUrl;
    let pinReady = false;
    if (locationUrl && previousLocation === null && application.status === 'pending') {
      try {
        const coords = await resolvePin(locationUrl);
        // An overlapping retry or a later dashboard edit may have set a link.
        const { data: updated, error: locationError } = await supabase.from('stores')
          .update({ location_url: locationUrl, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null })
          .eq('id', application.id).eq('status', 'pending')
          .is('location_url', null).select('id,latitude,longitude').maybeSingle();
        locationSaved = Boolean(!locationError && updated);
        pinReady = locationSaved && Number.isFinite(updated?.latitude) && Number.isFinite(updated?.longitude);
      } catch {
        // The application is already committed, even if the optional write failed.
        locationSaved = false;
      }
    }
    if (locationUrl && !pinReady) {
      // On replay inspect the stored link without replacing a manager's newer pin.
      try {
        const { data: stored } = await supabase.from('stores').select('location_url,latitude,longitude').eq('id', application.id).maybeSingle();
        locationSaved = stored?.location_url === locationUrl;
        pinReady = locationSaved && Number.isFinite(stored?.latitude) && Number.isFinite(stored?.longitude);
      } catch { /* Keep the result of the committed write. */ }
    }
    if (!error && application.status === 'pending') notifyApplication(application.id, user);
    return NextResponse.json({ application, locationSaved, pinReady: locationUrl && locationSaved ? pinReady : null }, { status: error ? 200 : 201 });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}
