'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@/lib/catalog';
import { LEGAL_DOCUMENTS, LEGAL_VERSION, type LegalDocumentId } from '@/lib/legal';
import { historyDocuments, loadLegalPage, type LegalEvent } from '@/lib/admin-legal-history';
import { createSupabaseBrowserClient } from '@/lib/supabase';

function actionLabel(row: LegalEvent, ar: boolean) {
  if (row.event_kind === 'acknowledged') return ar ? 'إقرار بالاطلاع' : 'Notice acknowledged';
  if (row.document_id === 'terms') return ar ? 'قبول الشروط' : 'Terms accepted';
  return ar ? 'قبول المستند' : 'Document accepted';
}

export function LegalAdminPanel({ locale }: { locale: Locale }) {
  const ar = locale === 'ar';
  const [document, setDocument] = useState<LegalDocumentId | null>(null);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LegalEvent[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Africa/Cairo' });

  useEffect(() => {
    let active = true;
    async function readHistory() {
      try {
        const page = await loadLegalPage(createSupabaseBrowserClient(), document, before);
        if (!active) return;
        setRows(previous => before ? previous.concat(page.events) : page.events);
        setNext(page.next);
      } catch {
        if (!active) return;
        setRows([]);
        setNext(null);
        setFailed(true);
      } finally {
        if (active) setBusy(false);
      }
    }
    void readHistory();
    return () => { active = false; };
  }, [document, before, revision]);

  function restart(filter: LegalDocumentId | null) {
    setBusy(true);
    setFailed(false);
    setBefore(null);
    setNext(null);
    setRows([]);
    setDocument(filter);
    refresh(n => n + 1);
  }

  const query = search.trim().toLocaleLowerCase();
  const matches = rows.filter(row => [
    row.id, row.document_id, LEGAL_DOCUMENTS[row.document_id].title[locale], row.version, row.document_hash,
    row.locale, actionLabel(row, ar), row.accepted_at, dates.format(new Date(row.accepted_at)),
  ].join(' ').toLocaleLowerCase().includes(query));

  return <section className="admin-panel admin-review-panel">
    <div className="panel-heading">
      <p>{ar ? 'سجل للقراءة فقط يوضح المستند وإصداره واللغة والإجراء ووقته لكل معرّف داخلي.' : 'Read-only history of each internal ID’s document, version, language, action and timestamp.'}</p>
      <button className="outline-btn" type="button" disabled={busy} onClick={() => restart(document)}>{ar ? 'تحديث' : 'Refresh'}</button>
    </div>
    <div className="admin-review-toolbar">
      <label className="garment-field">{ar ? 'المستند' : 'Document'}
        <select value={document ?? ''} onChange={event => {
          setSearch('');
          restart(historyDocuments.find(id => id === event.target.value) ?? null);
        }}>
          <option value="">{ar ? 'كل المستندات' : 'All documents'}</option>
          {historyDocuments.map(id => <option value={id} key={id}>{LEGAL_DOCUMENTS[id].title[locale]}</option>)}
        </select>
      </label>
      <label className="garment-field">{ar ? 'البحث في السجلات المحمّلة' : 'Search loaded records'}
        <input type="search" autoComplete="off" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
    </div>
    {failed && <p role="alert" className="admin-state is-error">{ar ? 'تعذر تحميل السجل. حاول تحديثه مرة أخرى.' : 'Could not load the history. Try refreshing it.'}</p>}
    {!failed && !busy && !rows.length && <p role="status" className="admin-state">{ar ? 'لا توجد سجلات بعد.' : 'No records yet.'}</p>}
    {!busy && rows.length > 0 && !matches.length && <p role="status">{ar ? 'لا توجد نتائج مطابقة في السجلات المحمّلة.' : 'No matches in the loaded records.'}</p>}
    {matches.length > 0 && <div className="admin-review-list">
      {matches.map(row => <details key={row.id} className="admin-review-card">
        <summary>{LEGAL_DOCUMENTS[row.document_id].title[locale]} · {actionLabel(row, ar)} · <time dateTime={row.accepted_at}>{dates.format(new Date(row.accepted_at))}</time></summary>
        <dl className="admin-review-details legal-audit-record">
          <div><dt>{ar ? 'معرّف السجل' : 'Record ID'}</dt><dd><bdi>{row.id}</bdi></dd></div>
          <div><dt>{ar ? 'اللغة' : 'Language'}</dt><dd><bdi>{row.locale}</bdi></dd></div>
          <div><dt>{ar ? 'الإصدار' : 'Version'}</dt><dd><bdi>{row.version}</bdi></dd></div>
          <div><dt>{ar ? 'بصمة المستند' : 'Document hash'}</dt><dd dir="ltr"><code>{row.document_hash}</code></dd></div>
        </dl>
        {row.version === LEGAL_VERSION && <a href={`/${row.locale}/${row.document_id}`}>{ar ? 'عرض المستند بلغته المسجلة' : 'Read document in recorded language'}</a>}
      </details>)}
    </div>}
    {busy && <p role="status" className="admin-state">{ar ? 'جارٍ تحميل السجل…' : 'Loading history…'}</p>}
    {next && <div className="admin-review-actions">
      <button type="button" className="outline-btn" disabled={busy} onClick={() => { setBusy(true); setBefore(next); }}>
        {ar ? 'تحميل سجلات أقدم' : 'Load older records'}
      </button>
    </div>}
  </section>;
}
