'use client';

import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { authFailure } from '@/lib/auth-feedback';
import { useAuthCooldown } from '@/lib/use-auth-cooldown';
import { reportFieldError, submitOnce } from '@/lib/form-submit';
import { completeRecovery } from '@/lib/recovery-session';
import { PageBrand } from './PageBrand';
import type { Locale } from '@/lib/catalog';
import { createSupabaseBrowserClient } from '@/lib/supabase';

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function PasswordRecovery({ locale, mode, formId }: {
  locale: Locale;
  formId?: string;
  mode: 'request' | 'reset' | 'invalid' | 'limited';
}) {
  const t = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const ready = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const [busy, setBusy] = useState(false);
  const cooldown = useAuthCooldown(locale);
  const [status, setStatus] = useState<'ready' | 'invalid' | 'logout_required' | 'done'>('ready');
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    if (busy || status !== 'ready' || cooldown.waiting) return;
    const fields = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const { auth } = createSupabaseBrowserClient();
      if (mode === 'request') {
        const callback = new URL('/auth/callback', window.location.origin);
        callback.searchParams.set('next', '/' + locale + '/reset-password');
        const result = await auth.resetPasswordForEmail(String(fields.get('email')).trim(), {redirectTo: callback.href});
        if (result.error) throw result.error;
        setStatus('done');
      } else if (mode === 'reset') {
        const password = String(fields.get('password'));
        if (password !== fields.get('confirm')) {
          const text = t('كلمتا المرور غير متطابقتين.', 'Passwords do not match.');
          reportFieldError(event.currentTarget, '[name="confirm"]', text);
          setError(text);
          return;
        }
        setStatus(await completeRecovery(auth, formId, password));
      }
    } catch (reason) {
      cooldown.onFailure(reason);
      const code = (reason as { code?: string } | null)?.code;
      if (mode === 'reset' && (code === 'session_not_found' || code === 'session_expired' ||
          (reason instanceof Error && reason.name === 'AuthSessionMissingError'))) {
        setStatus('invalid');
        return;
      }
      const fallback = code === 'same_password'
        ? t('اختر كلمة مرور مختلفة عن الحالية.', 'Choose a password different from your current one.')
        : code === 'weak_password'
          ? t('اختر كلمة مرور أقوى من ٨ أحرف على الأقل.', 'Choose a stronger password of at least 8 characters.')
          : t('تعذّر إكمال الطلب. حاول مجددًا بعد قليل.', 'Could not complete the request. Please try again shortly.');
      setError(authFailure(locale, reason, fallback));
    } finally { setBusy(false); }
  }
  const newLink = <a href={`/${locale}/forgot-password`}>{t('اطلب رابطًا جديدًا', 'Request a new link')}</a>;
  return <main className="onboarding-page" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <header className="onboarding-header"><PageBrand locale={locale}/></header>
    <section className="onboarding-card account-portal-card">
      <h1>{t('إعادة تعيين كلمة المرور', 'Reset your password')}</h1>
      {mode === 'invalid' || status === 'invalid' ? <p role="alert">
        {t('تعذّر تأكيد رابط الاستعادة. قد يكون استُخدم من قبل أو انتهت صلاحيته. افتحه في المتصفح الذي طلبت منه الرابط.', 'We could not verify this reset link. It may have expired or been used. Open it in the browser where you requested it.')} {newLink}
      </p>
      : mode === 'limited' ? <p role="alert">{t('طلبات كثيرة. انتظر قليلًا ثم اطلب رابط استعادة جديدًا.', 'Too many requests. Wait a little before requesting another reset link.')} {newLink}</p>
      : status === 'logout_required' ? <p role="alert">{t('تم تغيير كلمة المرور، لكن تعذّر إنهاء الجلسة. سجّل الخروج من حسابك، خاصةً على جهاز مشترك.', 'Your password was changed, but sign-out failed. Sign out from your account, especially on a shared device.')} <a href={`/${locale}/account`}>{t('حسابي', 'My account')}</a></p>
      : status === 'done' ? <p role="status">{mode === 'request' ? t('إذا كان البريد مسجلًا، سيصلك رابط لإعادة تعيين كلمة المرور. افتحه في المتصفح الذي طلبت منه الرابط.', 'If the address is registered, a reset link will arrive by email. Open it in the browser where you requested it.') : t('تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن.', 'Password changed. You can now sign in.')}</p>
      : <form method="post" className="onboarding-form" aria-busy={busy} onSubmit={event => submitOnce(event, submit)}>
        {mode === 'request' ? <label>{t('البريد الإلكتروني','Email')}<input disabled={!ready} required maxLength={254} type="email" name="email" autoComplete="email" /></label>
        : <><p>{t('استخدم ٨ أحرف على الأقل.', 'Use at least 8 characters.')}</p><label>{t('كلمة المرور الجديدة','New password')}<input disabled={!ready} required minLength={8} type="password" name="password" autoComplete="new-password" /></label>
          <label>{t('تأكيد كلمة المرور','Confirm password')}<input disabled={!ready} required minLength={8} type="password" name="confirm" autoComplete="new-password" /></label></>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary-btn" disabled={!ready || busy || cooldown.waiting}>{cooldown.waiting ? cooldown.label : busy ? t('جارٍ تنفيذ الطلب…', 'Working…') : mode === 'request' ? t('أرسل رابط الاستعادة','Send reset link') : t('حفظ كلمة المرور','Save password')}</button>
      </form>}
      <a href={`/${locale}/login`}>{t('العودة لتسجيل الدخول', 'Back to sign in')}</a>
    </section>
  </main>;
}
