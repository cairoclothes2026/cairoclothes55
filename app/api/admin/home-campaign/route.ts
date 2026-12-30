import { hasAdminSession } from '@/lib/admin-session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { readStoreForm, storeWriteBudget } from '@/lib/store-request';
import { parseCampaign } from '@/lib/home-campaign';
import { campaignStore } from '@/lib/campaign-provider';

const limitSaves = storeWriteBudget(5);
const headers = { 'Cache-Control': 'private, no-store' };
function failure(error: string, status: number) {
  return Response.json({ error }, { status, headers });
}

async function handle(request: Request, saving: boolean) {
  if (saving) {
    if (request.headers.get('origin') !== new URL(request.url).origin ||
        request.headers.get('sec-fetch-site') === 'cross-site') return failure('invalid_origin', 403);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return failure('unsupported_media_type', 415);
    }
  }
  try {
    const db = await createSupabaseServerClient();
    const { data: { user }, error } = await db.auth.getUser();
    if (error || !user) return failure('authentication_required', 401);
    if (!await hasAdminSession(db)) return failure('admin_required', 403);
    if (!saving) return Response.json({ campaign: await campaignStore.read() }, { headers });

    const limited = limitSaves(user.id);
    if (limited) return limited;
    const payload = await readStoreForm(request, 1024);
    if (payload instanceof Response) return payload;
    const config = parseCampaign(payload);
    if (!config) return failure('invalid_request', 400);
    return Response.json({ campaign: await campaignStore.save(config) }, { headers });
  } catch {
    return failure('service_unavailable', 503);
  }
}

export function GET(request: Request) { return handle(request, false); }
export function POST(request: Request) { return handle(request, true); }
