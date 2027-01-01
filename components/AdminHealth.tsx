'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { Locale } from '@/lib/catalog';
import type { HealthSnapshot } from '@/lib/admin-daily';
import { checkDocument, percentiles, runChecks, type Check, type CheckId, type CheckResult } from '@/lib/health-check';

function tasks(): Check[] {
  const documents = [['home','/'], ['stores','/ar/stores'], ['sitemap','/sitemap.xml']] as const;
  const checks: Check[] = documents.map(([id, path]) => ({
    id,
    async run(signal) {
      const response = await fetch(path, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error' });
      if (!response.ok) throw new Error('unavailable');
      return checkDocument(id, await response.text());
    },
  }));
  checks.splice(1, 0, {id: 'catalog', async run(signal) {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { accessToken: async () => null, db: { retry: false }, global: {
        fetch: (input, init) => fetch(input, { ...init, credentials: 'omit', cache: 'no-store' })
      } });
    const res = await db.from('products').select('id').eq('active',true).limit(1).abortSignal(signal);
    if (res.error || !res.data) throw new Error('unavailable');
    return res.data.length ? 'ok' : 'empty';
  }});
  return checks;
}

export function AdminHealth({locale, onCheck}: {locale: Locale; onCheck: (check: HealthSnapshot) => void}) {
  const t = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const names: Record<CheckId,string> = {home:t('الرئيسية','Homepage'),catalog:t('قراءة منتج منشور','Public product read'),stores:t('دليل المحلات','Store directory'),sitemap:t('خريطة الموقع','Sitemap')};
  const statuses = {ok:t('يعمل','Available'),slow:t('أبطأ من ٣ ثوانٍ','Over 3 seconds'),failed:t('تعذّر التحقق','Check failed'),empty:t('لا توجد منتجات ظاهرة','No visible products')};
  const [series,setSeries] = useState<{time: number; results: CheckResult[]}[]>([]);
  const [busy,setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, []);
  async function check() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const results = await runChecks(tasks(),AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
      if (!controller.signal.aborted) {
        const snapshot = { time: Date.now(), results };
        setSeries(prev => [...prev.slice(-99), snapshot]);
        onCheck(snapshot);
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const latest = series.at(-1);
  const unit = t('ملّي ثانية','ms');
  const date = (n:number) => new Date(n).toLocaleTimeString(locale === 'ar' ? 'ar-EG' : 'en-GB');
  return <section className="admin-panel">
    <div className="admin-search-control">
      <div><strong>{t('فحص الصفحات العامة','Check public pages')}</strong>
        <p>{t('يقيس وقت الاستجابة من جهازك. تبقى آخر ١٠٠ جولة في هذه الشاشة حتى مغادرتها، دون تتبّع الزوار.','Measures response times from this device. The last 100 runs stay here until you leave this screen. No visitor tracking.')}</p>
      </div>
      <button className="primary-btn" type="button" disabled={busy} onClick={() => void check()}>{busy ? t('جارٍ الفحص…','Checking…') : t('افحص الآن','Run checks')}</button>
    </div>
    {latest && <>
      {latest.results.some(r=>r.state!=='ok') && <p className="admin-state is-error" role="alert">{t('راجع النتائج أدناه، ثم أعد الفحص للتأكد من استمرار المشكلة.','Check the results below and retry to see whether the issue persists.')}</p>}
      <p role="status">{t('آخر فحص','Last check')} {date(latest.time)} · {t('بدأ القياس','Started')} {date(series[0].time)}</p>
      {latest.results.map(({id, state, ms})=>{
        const stats=percentiles(series.flatMap(s=>s.results.filter(r=>r.id===id && r.state!=='failed').map(r=>r.ms)));
        return <div className="admin-search-control" key={id}><div>
          <strong>{names[id]}</strong><p>{statuses[state]} · {ms} {unit}</p>
          {stats.count>1 && <p>{t('عدد الاستجابات','Responses')} {stats.count} · {t('الوسيط','Median')} {stats.median} {unit}
            {stats.p95!==null && <> · P95 {stats.p95} {unit}</>}{stats.p99!==null && <> · P99 {stats.p99} {unit}</>}</p>}
        </div></div>;
      })}
      <p>{t('يظهر P95 بعد ٢٠ استجابة وP99 بعد ١٠٠. يستبعد الحساب محاولات الفحص الفاشلة.','P95 appears after 20 responses and P99 after 100. Failed checks are excluded.')}</p>
    </>}
  </section>;
}
