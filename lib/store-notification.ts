import { after } from 'next/server';
import { mailEnabled, sendNotice, validId } from '../ops/silk-19/metrics.js';
import type { createSupabaseServerClient } from '@/lib/supabase-server';

type AdminSession = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Owner = { email?: string; email_confirmed_at?: string };

// Never couple the result of an already committed store change to a network
// request. No raw error, email, identifier, or provider response is logged.
function notify(task: () => Promise<string>) {
  if (!mailEnabled(process.env)) return;
  try {
    after(async () => {
      try {
        const result = await task();
        if (result !== 'accepted') console.warn('store_notice', result);
      } catch {
        console.warn('store_notice_unavailable');
      }
    });
  } catch {
    console.warn('store_notice_not_scheduled');
  }
}

export function notifyApplication(id: string, user: Owner) {
  if (!validId(id) || !user.email_confirmed_at || !user.email) return;
  const email = user.email;
  notify(() => sendNotice(process.env, 'pending', id, '1', email));
}

// Only a single confirmed moderation event can issue a notification. Never
// infer a recipient from a public contact address or from the request body.
export function notifyDecision(db: AdminSession, result: { store_id?: string; status?: string } | null) {
  const id = result?.store_id;
  const status = result?.status;
  if (!id || !validId(id) || !status || !['active', 'paused', 'rejected'].includes(status)) return;
  notify(async () => {
    const { data, error } = await db.rpc('cc_verified_notice_recipient', { p_store_id: id, p_status: status });
    if (error) return 'lookup_unavailable';
    if (!data?.email || typeof data.event_id !== 'string') return 'skipped';
    return sendNotice(process.env, status, id, data.event_id, data.email);
  });
}
