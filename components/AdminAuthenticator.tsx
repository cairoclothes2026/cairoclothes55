'use client';

import { useState, type FormEvent } from 'react';
import { createSupabaseBrowserClient } from '@/lib/supabase';
import type { Locale } from '@/lib/catalog';

type Factor = { id: string; friendly_name?: string };
type Setup = { id: string; secret: string; qr: string };

export function AdminAuthenticator({ locale, onVerified }: { locale: Locale; onVerified?: () => void }) {
  const tx = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const [busy, setBusy] = useState(false);
  const [factors, setFactors] = useState<Factor[]>([]);
  const [selected, setSelected] = useState('');
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');

  async function start(addBackup = false) {
    setBusy(true);
    setMessage('');
    setCode('');
    try {
      const mfa = createSupabaseBrowserClient().auth.mfa;
      const listing = await mfa.listFactors();
      if (listing.error) throw listing.error;
      const verified = listing.data.totp.filter(f => f.status === 'verified');
      setFactors(verified);
      if (verified.length && !addBackup) {
        setSelected(verified[0].id);
        return;
      }
      if (addBackup) {
        const level = await mfa.getAuthenticatorAssuranceLevel();
        if (level.error || level.data.currentLevel !== 'aal2') {
          setMessage(tx('أكّد رمز التطبيق الحالي الأول.', 'Verify your current authenticator first.'));
          return;
        }
      }
      const enrolled = await mfa.enroll({ factorType: 'totp', issuer: 'Cairo Clothes', friendlyName: 'Cairo Clothes ' + new Date().toISOString() });
      if (enrolled.error) throw enrolled.error;
      setSelected(enrolled.data.id);
      setSetup({ id: enrolled.data.id, secret: enrolled.data.totp.secret, qr: enrolled.data.totp.qr_code });
    } catch {
      setMessage(tx('تعذر فتح إعداد التطبيق. حاول مرة تانية.', 'Could not start authenticator setup. Please retry.'));
    } finally { setBusy(false); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const mfa = createSupabaseBrowserClient().auth.mfa;
      const result = await mfa.challengeAndVerify({ factorId: selected, code });
      if (result.error) throw result.error;
      window.dispatchEvent(new Event('cc:otp-verified'));
      setSetup(null);
      setSelected('');
      setFactors([]);
      setMessage(tx('تم تأكيد التطبيق على الجهاز ده.', 'Authenticator verified on this device.'));
      onVerified?.();
    } catch {
      setMessage(tx('تعذر تأكيد الرمز. جرّب الرمز التالي.', 'Could not verify the code. Try the next code.'));
    } finally { setBusy(false); setCode(''); }
  }

  return <section aria-label={tx('تطبيق المصادقة', 'Authenticator')}>
    <h2>{tx('تطبيق المصادقة', 'Authenticator')}</h2>
    {!selected && <button type="button" className="outline-btn" disabled={busy} onClick={() => void start()}>{tx('تسجيل التطبيق أو تأكيده', 'Set up or verify authenticator')}</button>}
    {selected && <form onSubmit={verify}>
      {setup ? <div><p>{tx('افتح Google Authenticator واضغط + ثم امسح رمز QR الظاهر هنا.', 'In Google Authenticator, tap + and scan this QR code.')}</p>
        {/* Supabase supplies a private, in-memory SVG data URL. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt={tx('رمز إعداد تطبيق المصادقة', 'Authenticator setup QR code')} width={240} height={240} style={{ background: 'white', padding: 12, maxWidth: '100%', height: 'auto' }} />
        <details><summary>{tx('إدخال المفتاح يدويًا', 'Enter the setup key manually')}</summary><p>{tx('أضف المفتاح يدويًا في تطبيق المصادقة، ثم أدخل رمز التطبيق هنا.', 'Add this setup key manually in your authenticator, then enter its code here.')} <code dir="ltr">{setup.secret}</code></p></details></div> :
        <label>{tx('التطبيق', 'Authenticator')} <select value={selected} disabled={busy} onChange={e => { setSelected(e.target.value); setCode(''); }}>{factors.map(f => <option key={f.id} value={f.id}>{f.friendly_name || tx('تطبيق المصادقة', 'Authenticator')}</option>)}</select></label>}
      <label>{tx('رمز من ٦ أرقام', 'Six digit code')} <input required dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} /></label>
      <button type="submit" className="primary-btn" disabled={busy}>{tx('تأكيد', 'Verify')}</button>
      {!setup && <button type="button" className="outline-btn" disabled={busy} onClick={() => void start(true)}>{tx('إضافة جهاز احتياطي', 'Add a backup authenticator')}</button>}
    </form>}
    <p role="status">{message}</p>
  </section>;
}
