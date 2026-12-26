import { NextResponse } from 'next/server';
import { hasAdminSession } from '@/lib/admin-session';
import { legalRegistrationStatus } from '@/lib/legal-registration';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import type { PreviewAccess } from '@/lib/online-preview';

// Never put a viewer, membership or role into the public storefront HTML.
async function currentViewer(): Promise<PreviewAccess | null> {
  const db = await createSupabaseServerClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) return null;

  const { data: profile, error: profileError } = await db.from('profiles')
    .select('account_type,role').eq('id', user.id).maybeSingle();
  if (profileError || !profile) return null;
  if (profile.role === 'admin') {
    return (await hasAdminSession(db)) ? { userId: user.id, role: 'admin', stores: [] } : null;
  }
  if ((await legalRegistrationStatus(db)).required) return null;
  if (profile.account_type === 'customer') return { userId: user.id, role: 'customer', stores: [] };
  if (profile.account_type !== 'merchant') return null;

  const { data: memberships, error: memberError } = await db.from('store_members')
    .select('store_id').eq('profile_id', user.id).in('member_role', ['owner', 'manager']);
  if (memberError || !memberships?.length) return null;
  const { data, error: storeError } = await db.from('stores')
    .select('id,name_ar,name_en,area_id').eq('status', 'active').in('id', memberships.map(m => m.store_id));
  if (storeError || !data?.length) return null;
  return {
    userId: user.id, role: 'merchant',
    stores: data.map(s => ({ id: s.id, areaId: s.area_id, name: { ar: s.name_ar || s.name_en, en: s.name_en || s.name_ar } })),
  };
}

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
  try {
    return NextResponse.json(await currentViewer(), { headers });
  } catch {
    return NextResponse.json(null, { headers, status: 503 });
  }
}
