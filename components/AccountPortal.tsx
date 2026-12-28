'use client';

import { reportFieldError, submitOnce } from '@/lib/form-submit';

import { AuthProviderButtons } from '@/components/AuthProviderButtons';
import { authFailure, createEmailCodeGuard, isEmailUnconfirmed, registrationEmailNotice } from '@/lib/auth-feedback';
import { useAuthCooldown } from '@/lib/use-auth-cooldown';
import { PageBrand } from '@/components/PageBrand';
import { LegalConsentControl } from '@/components/LegalConsentControl';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Store, UserRound } from 'lucide-react';
import type { Locale } from '@/lib/catalog';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { clearRegistrationIntent, legalRegistrationStatus, registrationContinuationPath, saveRegistrationIntent } from '@/lib/legal-registration';

type Props = { locale: Locale; mode: 'login' | 'register'; callbackFailed?: boolean };
type AccountType = 'customer' | 'merchant';
type Notice = { kind: 'error' | 'success'; text: string } | null;

export function AccountPortal({ locale, mode, callbackFailed }: Props) {
  const ar = locale === 'ar';
  const registering = mode === 'register';
  const configured = isSupabaseConfigured();
  const heading = useRef<HTMLHeadingElement>(null);
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const cooldown = useAuthCooldown(locale);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [resending, setResending] = useState(false);
  // Separate from sign-in, so waiting for another email never blocks signing in.
  const resendCooldown = useAuthCooldown(locale);
  const [resendGuard] = useState(createEmailCodeGuard);
  const [providerPending, setProviderPending] = useState(false);
  const [notice, setNotice] = useState<Notice>(callbackFailed ? {
    kind: 'error',
    text: ar ? 'تعذّر تأكيد رابط الدخول. ابدأ تسجيل الدخول من جديد.' : 'We could not confirm your link. Please sign in again.',
  } : null);
  const [legalAccepted, setLegalAccepted] = useState(false);

  const tx = useCallback((arabic: string, english: string) => ar ? arabic : english, [ar]);

  const continueByAccountType = useCallback(async (expected?: AccountType) => {
    const supabase = createSupabaseBrowserClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error('authentication_required');
    if ((await legalRegistrationStatus(supabase)).required) {
      window.location.replace(registrationContinuationPath(locale, expected));
      return;
    }
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('role,account_type')
      .eq('id', user.id)
      .maybeSingle();
    if (error || !profile) throw new Error('account_setup_required');
    if (expected && (profile.role === 'admin' || profile.account_type !== expected)) throw new Error('account_type_conflict');
    const destination = profile.role === 'admin'
      ? `/${locale}/admin`
      : profile.account_type === 'merchant'
        ? `/${locale}/store-dashboard`
        : `/${locale}`;
    window.location.assign(destination);
  }, [locale]);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    const supabase = createSupabaseBrowserClient();
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!active || !data.user) return;
      try {
        await continueByAccountType();
      } catch {
        if (active) setNotice({ kind: 'error', text: tx('تعذّر تحميل بيانات حسابك. حاول مرة أخرى بعد قليل.', 'Could not load your account. Please try again shortly.') });
      }
    });
    return () => { active = false; };
  }, [configured, continueByAccountType, tx]);

  const previousAccountType = useRef(accountType);
  useEffect(() => {
    if (previousAccountType.current !== accountType) heading.current?.focus();
    previousAccountType.current = accountType;
  }, [accountType]);

  function chooseAccountType(type: AccountType | null) {
    if (busy || providerPending) return;
    setAccountType(type);
    setLegalAccepted(false);
    setNotice(null);
  }

  const registrationTitle = accountType === 'customer'
    ? tx('إنشاء حساب متسوّق', 'Create a shopper account')
    : accountType === 'merchant'
      ? tx('إنشاء حساب محل', 'Create a store account')
      : tx('اختر نوع حسابك', 'Choose your account type');

  function callbackUrl(next: string) {
    const callback = new URL('/auth/callback', window.location.origin);
    callback.searchParams.set('next', next);
    return callback.toString();
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    if (busy || resending || providerPending || cooldown.waiting) return;
    const form = event.currentTarget;
    setBusy(true);
    setNotice(null);
    setUnconfirmedEmail('');
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      await continueByAccountType();
    } catch (error) {
      cooldown.onFailure(error);
      if ((error as { code?: string })?.code === 'invalid_credentials') {
        form.querySelector<HTMLInputElement>('#account-password-3')?.focus();
      }
      if (isEmailUnconfirmed(error)) setUnconfirmedEmail(email.trim());
      setNotice({ kind: 'error', text: authFailure(locale, error, error instanceof Error && ['account_setup_required', 'legal_status_unavailable'].includes(error.message)
        ? tx('تعذر تحميل حسابك. حاول مرة أخرى.', 'Could not load your account. Please try again.')
        : tx('البريد الإلكتروني أو كلمة المرور غير صحيحة.', 'Email address or password is incorrect.')) });
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    if (!unconfirmedEmail || busy || resending || providerPending || resendCooldown.waiting) return;
    if (resendGuard.begin('send') !== 'ready') return;
    setResending(true);
    try {
      const { error } = await createSupabaseBrowserClient().auth.resend({
        type: 'signup',
        email: unconfirmedEmail,
        options: { emailRedirectTo: callbackUrl(registrationContinuationPath(locale)) },
      });
      if (error) throw error;
      resendCooldown.onEmailSent();
      setNotice({ kind: 'success', text: tx(
        `أرسلنا رابط تأكيد جديدًا إلى ${unconfirmedEmail}. افتحه في نفس المتصفح لإكمال الدخول.`,
        `We sent a new confirmation link to ${unconfirmedEmail}. Open it in this browser to finish signing in.`,
      ) });
    } catch (error) {
      resendCooldown.onFailure(error);
      setNotice({ kind: 'error', text: authFailure(locale, error,
        tx('تعذّر إرسال رابط التأكيد. حاول مرة أخرى بعد قليل.', 'Could not send the confirmation link. Please try again shortly.')) });
    } finally {
      resendGuard.finish();
      setResending(false);
    }
  }

  async function registerByEmail(event: FormEvent<HTMLFormElement>) {
    if (busy || providerPending || cooldown.waiting) return;
    if (!legalAccepted) {
      setNotice({ kind: 'error', text: tx('وافق على الشروط واطّلع على إشعار الخصوصية للمتابعة.', 'Agree to the terms and acknowledge the privacy notice to continue.') });
      return;
    }
    if (password.length < 8 || password !== confirmPassword) {
      const text = password.length < 8
        ? tx('كلمة المرور يجب أن تكون 8 أحرف على الأقل.', 'Password must be at least 8 characters.')
        : tx('كلمتا المرور غير متطابقتين.', 'Passwords do not match.');
      reportFieldError(event.currentTarget, password.length < 8 ? '#account-password-1' : '#account-password-2', text);
      setNotice({ kind: 'error', text });
      return;
    }
    setBusy(true);
    setNotice(null);
    let intentId: string | undefined;
    try {
      intentId = await saveRegistrationIntent({ accountType: 'customer', locale, email });
      const next = registrationContinuationPath(locale, 'customer', intentId);
      const { data, error } = await createSupabaseBrowserClient().auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: callbackUrl(next),
          data: { full_name: fullName.trim(), account_type: 'customer' },
        },
      });
      if (error && error.code !== 'user_already_exists' && error.code !== 'email_exists') throw error;
      if (data.session) {
        window.location.assign(next);
      } else {
        if (error || data.user?.identities?.length === 0) clearRegistrationIntent(intentId);
        cooldown.onEmailSent();
        setNotice({ kind: 'success', text: registrationEmailNotice(locale) });
      }
    } catch (error) {
      cooldown.onFailure(error);
      clearRegistrationIntent(intentId);
      setNotice({ kind: 'error', text: authFailure(locale, error,
        tx('تعذّر إنشاء الحساب. تحقّق من البريد وكلمة المرور ثم حاول مرة أخرى.', 'Could not create the account. Check the email and password, then try again.')) });
    } finally {
      setBusy(false);
    }
  }

  if (!configured) return <main className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}><section className="onboarding-card"><div className="onboarding-message error">{tx('تسجيل الدخول غير متاح في النسخة التجريبية.', 'Sign-in is unavailable in the demo version.')}</div></section></main>;

  return (
    <main className="onboarding-page" dir={ar ? 'rtl' : 'ltr'} lang={locale}>
      <header className="onboarding-header"><PageBrand locale={locale} /><a href={`/${locale}/stores`}>{tx('تصفّح المحلات', 'Browse stores')}</a></header>
      <section className="onboarding-card account-portal-card">
        {!accountType && <div className="eyebrow dark">{registering ? tx('إنشاء حساب جديد', 'CREATE AN ACCOUNT') : tx('الدخول الموحد', 'ONE SIGN-IN FOR ALL ACCOUNTS')}</div>}
        <h1 ref={heading} tabIndex={-1}>{registering ? registrationTitle : tx('تسجيل الدخول', 'Sign in')}</h1>
        {registering && !accountType && <>
          <p>{tx('اختر نوع الحساب المناسب لك للمتابعة.', 'Choose the account type that suits you.')}</p>
          <div className="account-type-choices">
            <button type="button" onClick={() => chooseAccountType('customer')}><UserRound size={22} aria-hidden="true" /><b>{tx('حساب متسوّق', 'Shopper account')}</b><small>{tx('تصفّح الملابس واحفظ بياناتك الشخصية.', 'Discover clothing and save your personal details.')}</small></button>
            <button type="button" onClick={() => chooseAccountType('merchant')}><Store size={22} aria-hidden="true" /><b>{tx('حساب محل', 'Store account')}</b><small>{tx('أنشئ صفحة لمحلك وأرسلها للمراجعة.', 'Create a page for your store and submit it for review.')}</small></button>
          </div>
        </>}
        {registering && accountType === 'merchant' && <div className="account-choice-followup">
          <ol className="cc-merchant-steps" role="list" aria-label={tx('خطوات تسجيل المحل', 'Store registration steps')}>
            <li aria-current="step"><b aria-hidden="true">1</b>{tx('إنشاء الحساب', 'Create account')}</li>
            <li><b aria-hidden="true">2</b>{tx('بيانات المحل', 'Store details')}</li>
            <li><b aria-hidden="true">3</b>{tx('مراجعة الطلب', 'Review')}</li>
          </ol>
          <p>{tx('سجّل بالبريد أو بحساب اجتماعي، ثم أضف بيانات محلك وأرسلها للمراجعة.', 'Register with email or a social account, then enter your store details and submit them for review.')}</p>
          <LegalConsentControl locale={locale} accountType="merchant" checked={legalAccepted} onChange={setLegalAccepted} />
          <AuthProviderButtons locale={locale} mode="register" accountType="merchant" legalConsentConfirmed={legalAccepted} onPendingChange={setProviderPending} />
          <div className="account-divider"><span>{tx('أو بالبريد الإلكتروني', 'OR WITH EMAIL')}</span></div>
          <form className="onboarding-form" action={`/${locale}/join-store`} method="get">
            <button className="primary-btn" type="submit" disabled={!legalAccepted || providerPending}>{tx('المتابعة بالبريد الإلكتروني', 'Continue with email')} ↗</button>
          </form>
          <button className="onboarding-text-button" type="button" disabled={providerPending} onClick={() => chooseAccountType(null)}>{tx('العودة لاختيار نوع الحساب', 'Back to account type')}</button>
        </div>}
        {(!registering || accountType === 'customer') && <>
          {registering && <button type="button" disabled={busy || providerPending} className="onboarding-text-button account-back-button" onClick={() => chooseAccountType(null)}>{tx('تغيير نوع الحساب', 'Change account type')}</button>}
          <p>{registering ? tx('تابع باستخدام Google أو Facebook، أو سجّل ببريدك الإلكتروني واختر كلمة مرور لحسابك.', 'Continue with Google or Facebook, or register with your email and choose a password.') : tx('سجّل دخولك بالطريقة المرتبطة بحسابك. سنحوّلك تلقائيًا إلى مساحة المحل أو صفحة اكتشاف الملابس.', 'Sign in using the method connected to your account. We will direct you to your store space or clothing discovery.')}</p>
          {registering && <LegalConsentControl locale={locale} accountType="customer" checked={legalAccepted} onChange={setLegalAccepted} />}
          <AuthProviderButtons locale={locale} mode={registering ? 'register' : 'login'} accountType="customer" legalConsentConfirmed={legalAccepted} disabled={busy || resending} onPendingChange={setProviderPending} />
          <div className="account-divider"><span>{tx('أو', 'OR')}</span></div>
          {registering ? <form method="post" className="onboarding-form" aria-busy={busy} onSubmit={event => submitOnce(event, registerByEmail)}>
            <label>{tx('الاسم الشخصي', 'Your name')}<input required pattern=".*\S.*" name="name" autoComplete="name" maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
            <label>{tx('البريد الإلكتروني', 'Email address')}<input required name="email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <div className="onboarding-field">
              <label htmlFor="account-password-1">{tx('كلمة المرور (8 أحرف على الأقل)', 'Password (at least 8 characters)')}</label>
              <span className="auth-password-field">
                <input id="account-password-1" required type={showPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="button" className="auth-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>
              </span>
            </div>
            <div className="onboarding-field">
              <label htmlFor="account-password-2">{tx('تأكيد كلمة المرور', 'Confirm password')}</label>
              <span className="auth-password-field">
                <input id="account-password-2" required type={showConfirmPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                <button type="button" className="auth-password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>
              </span>
            </div>
            {notice && <div className={`onboarding-message ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}
            <button className="primary-btn sign-in-submit" type="submit" disabled={busy || providerPending || !legalAccepted || cooldown.waiting}>{cooldown.waiting ? cooldown.label : busy ? tx('جارٍ إنشاء الحساب…', 'Creating account…') : tx('إنشاء حساب متسوّق', 'Create shopper account')}</button>
          </form> : <form method="post" className="onboarding-form" aria-busy={busy} onSubmit={event => submitOnce(event, signIn)}>
            <label>{tx('البريد الإلكتروني', 'Email address')}<input required name="email" type="email" autoComplete="username" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <div className="onboarding-field">
              <label htmlFor="account-password-3">{tx('كلمة المرور', 'Password')}</label>
              <span className="auth-password-field">
                <input id="account-password-3" required type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                <button type="button" className="auth-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>
              </span>
            </div>
            <a className="onboarding-text-button" href={`/${locale}/forgot-password`}>{tx('نسيت كلمة المرور؟', 'Forgot password?')}</a>
            {notice && <div className={`onboarding-message ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}
            {unconfirmedEmail && <button className="onboarding-text-button" type="button" disabled={busy || resending || providerPending || resendCooldown.waiting} onClick={() => void resendConfirmation()}>
              {resendCooldown.waiting ? resendCooldown.label : resending ? tx('جارٍ الإرسال…', 'Sending…') : tx('إرسال رابط تأكيد جديد', 'Send a new confirmation link')}
            </button>}
            <button className="primary-btn sign-in-submit" type="submit" disabled={busy || resending || providerPending || cooldown.waiting}>{cooldown.waiting ? cooldown.label : busy ? tx('جارٍ تسجيل الدخول…', 'Signing in…') : tx('تسجيل الدخول', 'Sign in')}</button>
          </form>}
          {!registering && <p className="account-register-prompt">{locale === 'ar' ? 'ليس لديك حساب؟' : <>New to <span className="cc-wordmark">CAIRO CLOTHES</span>?</>} <a href={`/${locale}/register`}>{tx('حساب جديد', 'Create account')}</a></p>}
        </>}
      </section>
      <footer className="onboarding-footer"><bdi className="cc-wordmark" lang="en" dir="ltr">CAIRO CLOTHES</bdi> · {tx('اكتشف محليًا، اختر بثقة.', 'Discover local. Choose well.')}</footer>
    </main>
  );
}
