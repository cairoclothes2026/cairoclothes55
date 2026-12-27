import type { SupabaseClient } from '@supabase/supabase-js';
import type { Locale } from '@/lib/catalog';
import type { LegalDocumentId } from '@/lib/legal';

export const historyDocuments = ['terms', 'privacy', 'merchant-agreement', 'product-policy'] as const satisfies readonly LegalDocumentId[];

export type LegalEvent = {
  id: string;
  document_id: LegalDocumentId;
  version: string;
  document_hash: string;
  event_kind: 'accepted' | 'acknowledged';
  locale: Locale;
  accepted_at: string;
};

// Never fall back to the identity-bearing RPC, even while a migration is pending.
export async function loadLegalPage(db: Pick<SupabaseClient, 'rpc'>, document: LegalDocumentId | null, before: string | null) {
  const { data, error } = await db.rpc('list_minimal_legal_acceptances', {
    p_before_id: before,
    p_document_id: document,
  }).select('id,document_id,version,document_hash,event_kind,locale,accepted_at');
  if (error || !Array.isArray(data) || data.length > 50) throw new Error('legal_list_unavailable');
  let cursor = before;
  const events: LegalEvent[] = data.map(row => {
    const { id, document_id, version, document_hash, event_kind, locale, accepted_at } = row;
    if ((typeof id !== 'string' && !Number.isSafeInteger(id)) || !/^[1-9]\d{0,18}$/.test(String(id))
      || (cursor !== null && BigInt(id) >= BigInt(cursor))
      || !historyDocuments.includes(document_id) || (document !== null && document_id !== document)
      || typeof version !== 'string' || !version || typeof document_hash !== 'string' || !/^[a-f0-9]{64}$/.test(document_hash)
      || event_kind !== (document_id === 'privacy' ? 'acknowledged' : 'accepted')
      || (locale !== 'ar' && locale !== 'en') || typeof accepted_at !== 'string' || !Number.isFinite(Date.parse(accepted_at))) {
      throw new Error('legal_list_invalid');
    }
    cursor = String(id);
    return { id: cursor, document_id, version, document_hash, event_kind, locale, accepted_at };
  });
  return { events, next: events.length === 50 ? events[49].id : null };
}
