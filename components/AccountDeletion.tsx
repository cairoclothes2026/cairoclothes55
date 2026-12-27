'use client';

import { useEffect, useId, useState } from 'react';
import type { Locale } from '@/lib/catalog';
import { legalUrl } from '@/lib/legal';
import { createSupabaseBrowserClient } from '@/lib/supabase';
import './account-deletion.css';

type DeletionStatus = {
  eligible: boolean;
  account_type: 'customer' | 'merchant' | null;
  pending: boolean;
  recent_authentication: boolean;
};

export function AccountDeletion({ locale, accountType }: { locale: Locale; accountType: 'customer' | 'merchant' }) {
  const [status, setStatus] = useState<DeletionStatus | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fieldId = useId();
  const tx = (ar: string, en: string) => locale === 'ar' ? ar : en;

  useEffect(() => {
    const controller = new AbortController();
    async function readStatus() {
      try {
        const response = await fetch('/api/account/delete', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data: DeletionStatus = await response.json();
        if (!controller.signal.aborted) setStatus(data);
      } catch {
        // Other account actions remain usable when the deletion service is unavailable.
      }
    }
    void readStatus();
    return () => controller.abort();
  }, []);

  async function signInAgain() {
    setBusy(true);
    setError('');
    try {
      const { error: signOutError } = await createSupabaseBrowserClient().auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      window.location.replace(`/${locale}/login`);
    } catch {
      setError('reauthentication_failed');
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      for (let batch = 0; batch < 12; batch++) {
        const response = await fetch('/api/account/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ confirmed: true }),
        });
        const data: { deleted?: boolean; error?: string } = await response.json();
        if (response.status === 202) {
          setStatus((current) => current && { ...current, pending: true });
          continue;
        }
        if (response.ok && data.deleted) {
          await createSupabaseBrowserClient().auth.signOut({ scope: 'local' }).catch(() => undefined);
          window.location.replace(`/${locale}`);
          return;
        }
        const errorCode = data.error ?? 'deletion_unavailable';
        if (errorCode === 'reauthentication_required' || errorCode === 'authentication_required') {
          setStatus((current) => current && { ...current, recent_authentication: false });
        }
        if (errorCode === 'cleanup_interrupted') setStatus((current) => current && { ...current, pending: true });
        setError(errorCode);
        return;
      }
      setError('cleanup_interrupted');
    } catch {
      setError('deletion_unavailable');
    } finally {
      setBusy(false);
    }
  }

  if (!status?.eligible || status.account_type !== accountType) return null;

  let errorText = tx('تعذر إكمال الحذف الآن. حاول مرة أخرى أو تواصل معنا.', 'Could not complete deletion. Try again or contact us.');
  if (error === 'support_required') {
    errorText = tx(
      'الحساب مرتبط بمحل مشترك أو ببيانات تحتاج مراجعة. تواصل معنا عشان نساعدك في طلبك.',
      'This account has a shared store or records that need review. Contact us for help with your request.',
    );
  } else if (error === 'cleanup_interrupted') {
    errorText = tx('الحذف لسه قيد التنفيذ. اضغط متابعة الحذف لإكماله.', 'Deletion is in progress. Choose Continue deletion to finish.');
  } else if (error === 'reauthentication_failed') {
    errorText = tx('تعذر تسجيل الخروج. جرّب تسجيل الخروج من قائمة حسابك.', 'We could not sign you out. Try signing out from your account menu.');
  }

  const label = status.pending
    ? tx('متابعة الحذف', 'Continue deletion')
    : tx('حذف الحساب نهائيًا', 'Permanently delete account');

  return <section className="account-delete-section" aria-labelledby={`${fieldId}-heading`}>
    <h3 id={`${fieldId}-heading`}>{tx('حذف الحساب', 'Delete account')}</h3>
    {!expanded ? (
      <button className="outline-btn account-delete-button" type="button" onClick={() => setExpanded(true)}>{label}</button>
    ) : (
      <>
        <p>{accountType === 'merchant'
          ? tx(
            'سيُحذف حساب الدخول وبيانات حسابك والمحلات التي تملكها وحدك، بما فيها صفحاتها ومنتجاتها وصورها.',
            'This deletes your sign-in, account details and any stores you own alone, including their pages, products and images.',
          )
          : tx(
            'سيُحذف حساب الدخول وبيانات حسابك ومفضلاتك.',
            'This deletes your sign-in, account details and favorites.',
          )}</p>
        <p>{tx(
          'عند اكتمال الحذف نفصل سجلات اختياراتك الجديدة عن هويتك فورًا ونحذف منها ما يمكن ربطه بك. نستثني فقط الحد الأدنى المطلوب لنزاع قائم أو التزام محدد وموثّق، ونحذفه بمجرد انتهاء السبب.',
          'Once deletion is complete, we immediately disconnect new records of your choices from your identity and remove any evidence in them that can be linked to you. We keep only the minimum needed for an ongoing dispute or a specific, documented obligation and delete it as soon as that need ends.',
        )}</p>
        <p>{tx(
          'تظل سجلات ما قبل إصدار ٢٧ ديسمبر ٢٠٢٦ محفوظة مؤقتًا بعد الحذف، منفصلة وبوصول مقيّد، لحين تحديد مدة الاحتفاظ بها. قد تشمل معرّف الحساب ونوعه والاسم والبريد وطريقة الدخول وتاريخ إنشاء الحساب وتوقيت الاختيار.',
          'Records from before the 27 December 2026 update remain isolated with restricted access after deletion, pending a retention decision. They may include your account ID and type, name, email, sign-in method, account creation date and the time of your choice.',
        )}{' '}<a href={legalUrl(locale, 'privacy')} target="_blank" rel="noopener noreferrer">{tx('إشعار الخصوصية', 'Privacy Notice')}</a></p>
        {!status.recent_authentication ? (
          <>
            <p>{tx('سجّل الدخول من جديد لتأكيد هويتك، وبعدها ارجع للإعدادات لإكمال الحذف.', 'Sign in again to verify your identity, then return to settings to complete deletion.')}</p>
            <button className="outline-btn" type="button" disabled={busy} onClick={() => void signInAgain()}>{tx('تسجيل الدخول من جديد', 'Sign in again')}</button>
          </>
        ) : (
          <>
            <label className="account-delete-confirm" htmlFor={fieldId}>
              <input id={fieldId} type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
              {tx('أؤكد حذف الحساب نهائيًا. الإجراء لا يمكن التراجع عنه.', 'I confirm permanent account deletion. This cannot be undone.')}
            </label>
            <button className="outline-btn account-delete-button" type="button" disabled={busy || !confirmed} onClick={() => void deleteAccount()}>
              {busy ? tx('جارٍ الحذف…', 'Deleting…') : label}
            </button>
          </>
        )}
        {error && (
          <p role="alert">
            {errorText} <a href="mailto:cairoclothes2026@gmail.com">cairoclothes2026@gmail.com</a>
          </p>
        )}
      </>
    )}
  </section>;
}
