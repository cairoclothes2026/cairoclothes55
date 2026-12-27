'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSupabaseBrowserClient } from './supabase';
import { normalize } from './discovery-state';
import type { PreparedPage } from './use-discovery-page';
import { readSearchSettings } from './search-settings';

type Owner = { account: string | null };
type SearchState = {
  owner: Owner | null;
  term: string;
  requestId?: string;
  refresh?: number;
  remaining: number | null | undefined;
  balanceFailed: boolean;
  prepared?: PreparedPage;
  message: 'long' | 'login' | 'limit' | 'error' | null;
};
const initial: SearchState = { owner: null, term: '', remaining: undefined, balanceFailed: false, message: null };

export function useWeeklySearch(account: string | null, weeklyLimit: boolean | undefined, demo = false) {
  const owner = useMemo(() => ({ account }), [account]);
  const [edit, setEdit] = useState({ owner, value: '' });
  const draft = edit.owner === owner ? edit.value : '';
  const setDraft = useCallback((value: string) => setEdit({ owner, value }), [owner]);
  const [state, setState] = useState<SearchState>(initial);
  const [submitting, setSubmitting] = useState<Owner | null>(null);
  const busy = submitting === owner;
  const pending = useRef<number | null>(null);
  const attempt = useRef<{ account: string; term: string; id: string } | null>(null);
  const revision = useRef(0);
  const current = state.owner === owner ? state : initial;

  useEffect(() => () => {
    // A response for the previous account must never settle a new request.
    revision.current++;
    attempt.current = null;
    pending.current = null;
  }, [owner]);

  useEffect(() => {
    if (!account) return;
    let active = true;
    const version = revision.current;
    void createSupabaseBrowserClient().rpc('weekly_shopper_search', { p_request: null }).then(({ data, error }) => {
      if (active && version === revision.current) {
        setState(prev => ({ ...(prev.owner === owner ? prev : initial), owner, balanceFailed: Boolean(error || !data), remaining: error || !data ? undefined : data.remaining }));
      }
    });
    return () => { active = false; };
  }, [account, weeklyLimit, owner]);

  function clear() {
    revision.current++;
    attempt.current = null;
    pending.current = null;
    setSubmitting(null);
    setDraft('');
    setState(prev => ({ ...prev, term: '', requestId: undefined, refresh: undefined, prepared: undefined, message: null }));
  }

  function restoreTerm(term: string, requestId?: string) {
    attempt.current = null;
    if (pending.current) {
      revision.current++;
      pending.current = null;
      setSubmitting(null);
    }
    setDraft(term);
    setState(prev => ({ ...(prev.owner === owner ? prev : initial), owner, term, requestId, refresh: undefined, prepared: undefined, message: null }));
  }

  async function submit(prepare: (term: string) => Promise<PreparedPage>) {
    const term = draft.trim();
    if (!term) { clear(); return; }
    if (pending.current) return;
    if (Array.from(normalize(term)).length > 500) {
      setState({ ...current, owner, message: 'long' });
      return;
    }
    if (demo) { restoreTerm(term); return; }
    const version = ++revision.current;
    pending.current = version;
    setSubmitting(owner);
    try {
      if (!account) {
        const settings = await readSearchSettings();
        if (version === revision.current) {
          setState(settings.hide_guest_search ? { ...initial, owner, message: 'login' } : { ...initial, owner, term, refresh: version });
        }
        return;
      }
      // Read and validate the public page before consuming a weekly credit.
      // Only publish the result once this account's ledger permits the search.
      const prepared = await prepare(term);
      if (version !== revision.current) return;
      if (attempt.current?.account !== account || attempt.current.term !== term) {
        // Recheck the server on refresh. Its UUID ledger deduplicates within
        // the current week and still applies changes to the weekly limit.
        const activeId = term === current.term ? current.requestId : undefined;
        attempt.current = { account, term, id: activeId ?? crypto.randomUUID() };
      }
      const requestId = attempt.current.id;
      const { data, error } = await createSupabaseBrowserClient().rpc('weekly_shopper_search', { p_request: requestId });
      if (error || typeof data?.allowed !== 'boolean') throw new Error('quota_unavailable');
      if (version === revision.current) {
        setState({
          ...current, owner, balanceFailed: false, remaining: data.remaining,
          ...(data.allowed ? { term, requestId, prepared, refresh: version, message: null } : { message: 'limit' }),
        });
        attempt.current = null;
      }
    } catch {
      if (version === revision.current) setState({ ...current, owner, message: 'error' });
    } finally {
      if (pending.current === version) {
        pending.current = null;
        setSubmitting(null);
      }
    }
  }

  return { draft, setDraft, clear, submit, restoreTerm, busy, ...current };
}
