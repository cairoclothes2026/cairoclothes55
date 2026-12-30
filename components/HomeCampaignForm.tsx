'use client';

import { useEffect, useState } from 'react';
import type { Locale } from '@/lib/catalog';
import {
  CAMPAIGN_PALETTES, CAMPAIGN_TEMPLATES, CAMPAIGN_TILES, parseCampaign, type HomeCampaign,
} from '@/lib/home-campaign';
import { CampaignBanner, campaignDestinations, campaignTitles } from './HomeCampaign';
import styles from './HomeCampaignForm.module.css';

async function requestCampaign(update?: HomeCampaign, signal?: AbortSignal) {
  const response = await fetch('/api/admin/home-campaign', {
    mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(12000),
    ...(update ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(update),
    } : { method: 'GET' }),
  });
  if (!response.ok) throw new Error(String(response.status));
  const campaign = parseCampaign((await response.json())?.campaign);
  if (!campaign || (update && JSON.stringify(campaign) !== JSON.stringify(parseCampaign(update)))) {
    throw new Error('unconfirmed');
  }
  return campaign;
}

function localTime(utc: string | null) {
  if (!utc) return '';
  const date = new Date(utc);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function failed(error: unknown) {
  return error instanceof Error ? error.message : 'error';
}

export default function HomeCampaignForm({ locale }: { locale: Locale }) {
  const tx = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const [saved, setSaved] = useState<HomeCampaign | null>(null);
  const [draft, setDraft] = useState<HomeCampaign | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const palettes = { ink: tx('فحمي', 'Charcoal'), cream: tx('كريمي', 'Cream'), orange: tx('برتقالي', 'Orange') };

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let current = true;
    requestCampaign(undefined, controller.signal).then(campaign => {
      if (!current) return;
      setSaved(campaign);
      setDraft(campaign);
    }).catch(reason => {
      if (current) setError(failed(reason));
    }).finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [attempt]);

  const message = error === '401' || error === '403'
    ? tx('يلزم تسجيل الدخول والتحقق من حساب المدير.', 'Sign in and verify your administrator account.')
    : error === '429'
      ? tx('طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة.', 'Too many requests. Please wait and retry.')
      : draft
        ? tx('تعذّر تأكيد الحفظ. راجع الحالة المحفوظة قبل إعادة المحاولة.', 'Save not confirmed. Check the saved settings before retrying.')
        : tx('تعذّر تحميل إعدادات الواجهة.', 'Could not load homepage settings.');
  function reload() {
    setError('');
    setConfirmed(false);
    setDraft(null);
    setSaved(null);
    setAttempt(value => value + 1);
  }
  if (!draft || !saved) {
    return error ? <div role="alert">{message} <button type="button" className="outline-btn" onClick={reload}>{tx('أعد المحاولة', 'Retry')}</button></div>
      : <p role="status">{tx('جارٍ تحميل الإعدادات…', 'Loading settings…')}</p>;
  }

  function edit(changes: Partial<HomeCampaign>) {
    setConfirmed(false);
    setDraft(current => current && { ...current, ...changes });
  }

  async function save(settings: HomeCampaign) {
    const value = parseCampaign(settings);
    if (saving || !value) return;
    setSaving(true);
    setConfirmed(false);
    setError('');
    try {
      const result = await requestCampaign(value);
      setSaved(result);
      setDraft(result);
      setConfirmed(true);
    } catch (reason) {
      setError(failed(reason));
    } finally {
      setSaving(false);
    }
  }

  const remaining = CAMPAIGN_TILES.filter(id => !draft.tiles.includes(id));
  const valid = Boolean(parseCampaign(draft));
  return (
    <form className={'admin-panel ' + styles.form} onSubmit={event => { event.preventDefault(); void save(draft); }}>
      <fieldset disabled={saving}>
        <legend>{tx('شريط اختياري فوق البحث', 'Optional banner above search')}</legend>
        <label className={styles.toggle}>
          <input type="checkbox" checked={draft.enabled} onChange={e => edit({ enabled: e.target.checked })} />
          {tx('تفعيل الشريط في الفترة المحددة', 'Show the banner during the selected period')}
        </label>
        <div className={styles.fields}>
          <label>{tx('العنوان', 'Heading')}
            <select value={draft.template} onChange={e => edit({ template: e.target.value as HomeCampaign['template'] })}>
              {CAMPAIGN_TEMPLATES.map(id => <option key={id} value={id}>{campaignTitles[id][locale]}</option>)}
            </select>
          </label>
          <label>{tx('لون الخلفية', 'Background')}
            <select value={draft.palette} onChange={e => edit({ palette: e.target.value as HomeCampaign['palette'] })}>
              {CAMPAIGN_PALETTES.map(id => <option key={id} value={id}>{palettes[id]}</option>)}
            </select>
          </label>
        </div>
        <p>{tx('المواعيد بتوقيت جهازك. اترك البداية فارغة للعرض فورًا، والنهاية للعرض دون موعد انتهاء.',
          'Times use your device clock. Leave start blank for immediate display or end blank for no expiry.')}</p>
        <div className={styles.fields}>
          {(['startsAt', 'endsAt'] as const).map(key => (
            <label key={key}>{key === 'startsAt' ? tx('البداية', 'Start') : tx('النهاية', 'End')}
              <input type="datetime-local" value={localTime(draft[key])} aria-invalid={!valid}
                onChange={e => edit({ [key]: e.target.value ? new Date(e.target.value).toISOString() : null })} />
            </label>
          ))}
        </div>
        {!valid && <p role="alert">{tx('اختر نهاية بعد البداية.', 'End must be after start.')}</p>}
        <strong>{tx('الروابط بالترتيب من ١ إلى ٣', 'Links in order, up to three')}</strong>
        {draft.tiles.map((tile, index) => (
          <div key={tile} className={styles.row}>
            <label>{index + 1}
              <select value={tile} aria-label={tx('الرابط ', 'Link ') + (index + 1)} onChange={e => {
                const tiles = [...draft.tiles];
                tiles[index] = e.target.value as typeof tile;
                edit({ tiles });
              }}>
                {[tile, ...remaining].map(id => <option key={id} value={id}>{campaignDestinations[id][locale]}</option>)}
              </select>
            </label>
            <button className="outline-btn" type="button" disabled={index === 0} onClick={() => {
              const tiles = [...draft.tiles];
              [tiles[index - 1], tiles[index]] = [tile, tiles[index - 1]];
              edit({ tiles });
            }}>{tx('لأعلى', 'Move up')}</button>
            <button className="outline-btn" type="button" disabled={draft.tiles.length === 1}
              onClick={() => edit({ tiles: draft.tiles.filter(id => tile !== id) })}>{tx('إزالة', 'Remove')}</button>
          </div>
        ))}
        {draft.tiles.length < 3 && <button type="button" className="outline-btn" onClick={() => edit({ tiles: [...draft.tiles, remaining[0]] })}>
          {tx('إضافة رابط', 'Add link')}
        </button>}
      </fieldset>
      <strong>{tx('معاينة باللغتين قبل الحفظ', 'Preview in both languages before saving')}</strong>
      <CampaignBanner locale="ar" campaign={draft} preview />
      <CampaignBanner locale="en" campaign={draft} preview />
      <p>{tx('قد يستغرق ظهور التغييرات للزوار بضع دقائق.', 'Changes can take a few minutes to reach visitors.')}</p>
      <div className={styles.row}>
        <button type="submit" className="primary-btn" disabled={!valid || saving}>{tx('حفظ الإعدادات', 'Save settings')}</button>
        {saved.enabled && <button type="button" className="outline-btn" disabled={saving}
          onClick={() => void save({ ...saved, enabled: false })}>{tx('إيقاف الشريط الآن', 'Disable banner now')}</button>}
      </div>
      {error && <p role="alert">{message} <button className="outline-btn" type="button" onClick={reload}>
        {tx('استرجاع المحفوظ', 'Reload saved settings')}</button></p>}
      <p role="status">{saving ? tx('جارٍ الحفظ…', 'Saving…') : confirmed && (saved.enabled
        ? tx('تم حفظ مواعيد العرض وتفعيل الشريط.', 'Banner enabled with the saved schedule.')
        : tx('تم الحفظ والشريط متوقف.', 'Saved with banner disabled.'))}</p>
    </form>
  );
}
