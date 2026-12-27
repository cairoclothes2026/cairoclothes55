import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { loadLegalPage } from '../lib/admin-legal-history.ts';

const fields = ['id', 'document_id', 'version', 'document_hash', 'event_kind', 'locale', 'accepted_at'];
const event = {
  id: 51, document_id: 'privacy', version: '2026-11-23-v2', document_hash: 'a'.repeat(64),
  event_kind: 'acknowledged', locale: 'ar', accepted_at: '2026-12-27T15:00:00Z',
};

// Exercise the actual PostgREST request builder without connecting to a project.
function historyClient(respond) {
  return createClient('https://example.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const request = new URL(url);
      assert.equal(request.pathname, '/rest/v1/rpc/list_minimal_legal_acceptances');
      assert.equal(init.method, 'POST');
      assert.equal(request.searchParams.get('select'), fields.join(','));
      return respond(JSON.parse(init.body));
    } },
  });
}

test('admin history requests only record details and discards unrequested fields before search or display', async () => {
  const db = historyClient(body => {
    assert.deepEqual(body, { p_document_id: 'privacy', p_before_id: null });
    return Response.json([{ ...event, account_id: 'hidden', email: 'hidden', provider: 'hidden', full_name: 'hidden' }]);
  });
  const page = await loadLegalPage(db, 'privacy', null);
  assert.deepEqual(page, { events: [{ ...event, id: '51' }], next: null });
});

test('history loads one bounded page at a time and uses the oldest ID for the next request', async () => {
  let requests = 0;
  const db = historyClient(body => {
    requests++;
    assert.deepEqual(body, { p_document_id: null, p_before_id: requests === 1 ? null : '2' });
    if (requests === 1) return Response.json(Array.from({length: 50}, (_, i) => ({ ...event, id: 51 - i })));
    return Response.json([{ ...event, id: 1, document_id: 'merchant-agreement', event_kind: 'accepted', locale: 'en' }]);
  });
  const first = await loadLegalPage(db, null, null);
  assert.equal(requests, 1);
  assert.equal(first.next, '2');
  const last = await loadLegalPage(db, null, first.next);
  assert.equal(requests, 2);
  assert.equal(last.events[0].document_id, 'merchant-agreement');
  assert.equal(last.next, null);
});

test('when permission is denied or the new RPC is unavailable the panel never requests legacy evidence', async () => {
  for (const status of [403, 404]) {
    let requests = 0;
    const db = historyClient(() => { requests++; return Response.json({ message: 'blocked' }, { status }); });
    await assert.rejects(loadLegalPage(db, null, null), /legal_list_unavailable/);
    assert.equal(requests, 1);
  }
});

test('admin history rejects unexpected document, event, date, hash or cursor results', async () => {
  for (const row of [
    { ...event, document_id: 'terms', event_kind: 'accepted' }, { ...event, event_kind: 'accepted' },
    { ...event, document_hash: 'invalid' }, { ...event, accepted_at: 'invalid' }, { ...event, id: 52 },
  ]) {
    const db = historyClient(() => Response.json([row]));
    await assert.rejects(loadLegalPage(db, 'privacy', '52'), /legal_list_invalid/);
  }
});
