import type { SupabaseClient } from '@supabase/supabase-js';

// Use the session-bound public client. The database checks the signed JWT,
// active session and current role together, including for direct RPC callers.
export async function hasAdminSession(db: Pick<SupabaseClient, 'rpc'>) {
  const { data, error } = await db.rpc('is_platform_admin');
  return !error && data === true;
}
