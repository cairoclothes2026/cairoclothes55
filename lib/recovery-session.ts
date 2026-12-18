import type { SupabaseClient } from '@supabase/supabase-js';

export const recoveryCookie = 'cc-recovery-account';
export const recoveryPath = '/ar/reset-password';

// A marker identifies the session that completed PKCE. It is never a credential.
// A refresh retains session_id, while a later login by the same user does not.
export async function recoverySession(auth: Pick<SupabaseClient['auth'], 'getClaims'>, userId: string, token?: string) {
  const { data, error } = await auth.getClaims(token);
  if (error) throw error;
  if (!userId || data?.claims.sub !== userId || !data.claims.session_id) return null;
  return data.claims.session_id;
}

export async function recoveryFormId(sessionId: string) {
  const bytes = new TextEncoder().encode(sessionId);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

type ResetClient = Pick<SupabaseClient['auth'], 'getUser' | 'getClaims' | 'updateUser' | 'signOut'>;

export async function completeRecovery(auth: ResetClient, formId: string | undefined, password: string) {
  if (!formId) return 'invalid';
  const { data: { user }, error } = await auth.getUser();
  if (error) throw error;
  const session = user && await recoverySession(auth, user.id);
  if (!session || (await recoveryFormId(session)) !== formId) return 'invalid';

  const result = await auth.updateUser({ password });
  if (result.error) throw result.error;
  // Never advise retrying a password change that already succeeded.
  try {
    const { error: logoutError } = await auth.signOut({ scope: 'local' });
    return logoutError ? 'logout_required' : 'done';
  } catch {
    return 'logout_required';
  }
}
