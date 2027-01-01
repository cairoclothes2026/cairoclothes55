'use client';

import { AdminAuthenticator } from './AdminAuthenticator';
import { useAuthCooldown } from '@/lib/use-auth-cooldown';
import { authFailure } from '@/lib/auth-feedback';
import { ComplaintsInbox } from './ComplaintsInbox';
import { AdminHealth } from './AdminHealth';
import { AdminSearchSettings } from './AdminSearchSettings';
import { HomeCampaignEditor } from './HomeCampaignEditor';
import { EmailPreference } from './EmailPreference';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, LogOut, Settings, ShieldAlert, Store, Users } from 'lucide-react';
import type { Locale } from '@/lib/catalog';
import { mergeAlerts, photoSnapshot, type HealthSnapshot, type PhotoAlert, type PhotoSnapshot } from '@/lib/admin-daily';
import { ShopperAdminPanel } from '@/components/ShopperAdminPanel';
import { StoreAdminPanel } from '@/components/StoreAdminPanel';
import { LegalAdminPanel } from '@/components/LegalAdminPanel';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase';
import { PageBrand } from '@/components/PageBrand';

type Access = 'checking' | 'not-configured' | 'signed-out' | 'denied' | 'verify' | 'admin';
type Notice = { kind: 'info' | 'error' | 'success'; text: string } | null;
type AdminView = 'health' | 'search' | 'complaints' | 'stores' | 'shoppers' | 'legal' | 'campaign';

function translate(locale: Locale, arabic: string, english: string) {
  return locale === 'ar' ? arabic : english;
}

function isPhotoAlert(value: unknown): value is PhotoAlert {
  if (!value || typeof value !== 'object') return false;
  const { productId, failedAt } = value as Partial<PhotoAlert>;
  return typeof productId === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(productId)
    && typeof failedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(failedAt) && Number.isFinite(Date.parse(failedAt));
}

function RecheckPhotos({ productId, failedAt, locale }: PhotoAlert & { locale: Locale }) {
  const [state, setState] = useState<'ready' | 'busy' | 'queued' | 'later' | 'changed' | 'error'>('ready');
  const tx = (ar: string, en: string) => translate(locale, ar, en);
  async function recheck() {
    if (state !== 'ready' && state !== 'error') return;
    setState('busy');
    try {
      const response = await fetch('/api/admin/photo-alerts', {
        method: 'POST', mode: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, failedAt }), signal: AbortSignal.timeout(12000),
      });
      if (response.status === 202 && (await response.json()).queued === true) setState('queued');
      else setState(response.status === 429 ? 'later' : response.status === 409 ? 'changed' : 'error');
    } catch {
      setState('error');
    }
  }
  return <div>
    <button type="button" className="button-secondary" onClick={recheck} disabled={state !== 'ready' && state !== 'error'}>
      {state === 'busy' ? tx('جارٍ الإرسال…', 'Submitting…') : tx('إعادة فحص الصور', 'Recheck photos')}
    </button>
    <span role="status">
      {state === 'queued' && tx(' أُرسل طلب الفحص. يظل سجل الفشل ظاهرًا لمدة ٧ أيام.', ' Check queued. Failure history remains for 7 days.')}
      {state === 'later' && tx(' حدّث الصفحة بعد ٥ دقائق لإعادة الفحص.', ' Refresh after 5 minutes to check again.')}
      {state === 'changed' && tx(' تغيّر السجل. حدّث الصفحة.', ' Alert changed. Refresh this page.')}
      {state === 'error' && tx(' تعذّر تأكيد الإرسال. حاول مجددًا.', ' Could not confirm submission. Try again.')}
    </span>
  </div>;
}

function AdminPhotoAlerts({ locale, onSnapshot }: { locale: Locale; onSnapshot: (value: PhotoSnapshot | null) => void }) {
  const [lastApplication, setLastApplication] = useState<number>();
  const [alerts, setAlerts] = useState<PhotoAlert[]>([]);
  const [cursor, setCursor] = useState('');
  const [next, setNext] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [checkedAt, setCheckedAt] = useState(0);
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    if (failed) onSnapshot(null);
    else if (checkedAt) onSnapshot(photoSnapshot(alerts, checkedAt, complete));
  }, [alerts, checkedAt, complete, failed, onSnapshot]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/admin/photo-alerts' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), {
          mode: 'same-origin', cache: 'no-store', signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) {
            setAlerts([]);
            setCheckedAt(0);
            setLastApplication(undefined);
            onSnapshot?.(null);
          }
          return;
        }
        if (!response.ok) throw Error('unavailable');
        const data = await response.json();
        if (!controller.signal.aborted && Array.isArray(data?.alerts)) {
          const entries = data.alerts.filter(isPhotoAlert);
          setAlerts(old => mergeAlerts(cursor ? old : [], entries));
          setCheckedAt(Date.now());
          setComplete(data.complete === true);
          setNext(data.complete === false && typeof data.nextCursor === 'string' ? data.nextCursor : '');
          if (Number.isSafeInteger(data.lastApplication) && data.lastApplication > Date.now() - 86400000
            && data.lastApplication < Date.now() + 60000) setLastApplication(data.lastApplication);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [cursor, attempt, onSnapshot]);

  if (!alerts.length && !lastApplication && !next && !failed) return null;
  const tx = (ar: string, en: string) => translate(locale, ar, en);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo',
  });
  return <>
    {lastApplication && <p role="status" className="admin-state">
      {tx('آخر طلب انضمام لمحل خلال ٢٤ ساعة', 'Latest store application in the last 24 hours')} · <time dateTime={new Date(lastApplication).toISOString()}>{date.format(lastApplication)}</time>
    </p>}
    {alerts.length > 0 && <section className="admin-state is-error" aria-label={tx('تنبيهات صور المنتجات', 'Product photo alerts')}>
    <details>
      <summary><strong>{tx('تعذّرت معالجة صور منتجات', 'Product photo processing failed')} ({alerts.length})</strong></summary>
      <p>{tx('معرّف المنتج ووقت الفشل بتوقيت القاهرة', 'Product ID and failure time in Cairo')}</p>
      <ul>
        {alerts.map(({ productId, failedAt, cleanup }) => <li key={productId + failedAt + (cleanup ? 'cleanup' : 'processing')}>
          <bdi dir="ltr">{productId}</bdi> · <time dateTime={failedAt}>{date.format(new Date(failedAt))}</time>
          {cleanup ? <p>{tx('تعذّر تنظيف الصور. راجع المراجع المشتركة قبل أي حذف.', 'Cleanup failed. Review shared images before deletion.')}</p>
            : <RecheckPhotos productId={productId} failedAt={failedAt} locale={locale} />}
        </li>)}
      </ul>
    </details>
  </section>}
    {next && <button type="button" className="btn-outline" onClick={() => { setCursor(next); setNext(''); }}>
      {tx('عرض المزيد من تنبيهات الصور', 'Load more alerts')}
    </button>}
    {failed && <button type="button" className="btn-outline" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>
      {tx('تعذّر تحميل التنبيهات. أعد المحاولة', 'Alerts unavailable. Retry')}
    </button>}
  </>;
}

export function AdminReview({ locale }: { locale: Locale }) {
  const ar = locale === 'ar';
  const configured = isSupabaseConfigured();
  const [access, setAccess] = useState<Access>(() => configured ? 'checking' : 'not-configured');
  const [userId, setUserId] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const emailCooldown = useAuthCooldown(locale);
  const passwordCooldown = useAuthCooldown(locale);
  const [view, setView] = useState<AdminView>('stores');
  const [photos, setPhotos] = useState<PhotoSnapshot | null>();
  const [photoRevision, setPhotoRevision] = useState(0);
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
   const [notice, setNotice] = useState<Notice>(null);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const tx = (arabic: string, english: string) => ar ? arabic : english;
  const sections: Record<AdminView, string> = {
    health: tx('حالة الموقع', 'Site health'),
    search: tx('إعدادات البحث', 'Search settings'),
    campaign: tx('واجهة المواسم', 'Seasonal homepage'),
    stores: tx('حسابات المحلات', 'Store accounts'),
    complaints: tx('الرسائل والشكاوى', 'Messages and complaints'),
    shoppers: tx('حسابات المتسوقين', 'Shopper accounts'),
    legal: tx('سجل الموافقات والإقرارات', 'Acceptances and acknowledgements'),
  };
  const section = sections[view];
  useEffect(() => {
    if (!configured) return;
    let active = true;
    async function checkAccess() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !user) {
          setAccess('signed-out');
          return;
        }
        setUserId(user.id);
        setUserEmail(user.email ?? '');
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();
        if (!active) return;
        if (profileError || profile?.role !== 'admin') {
          setAccess('denied');
          return;
        }
        const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (!active) return;
        if (level.error || level.data.currentLevel !== 'aal2') {
          setAccess('verify');
          return;
        }
        const result = await supabase.rpc('is_platform_admin');
        if (active) setAccess(!result.error && result.data === true ? 'admin' : 'denied');
      } catch {
        if (active) setAccess('signed-out');
      }
    }
    void checkAccess();
    return () => { active = false; };
  }, [configured]);

  async function requestAdminLink(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (sendingLink || emailCooldown.waiting) return;
    setSendingLink(true);
    setNotice(null);
    try {
      const callback = new URL('/auth/callback', window.location.origin);
      callback.searchParams.set('next', `/${locale}/admin`);
      const { error } = await createSupabaseBrowserClient().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: callback.toString(), shouldCreateUser: false },
      });
      if (error) throw error;
      emailCooldown.onEmailSent();
      setNotice({ kind: 'success', text: translate(locale, 'إذا كان البريد مرتبطًا بحساب مدير، أرسلنا إليه رابط الدخول. افتحه في هذا المتصفح.', 'If this email belongs to an administrator, a sign-in link has been sent. Open it in this browser.') });
    } catch (error) {
      emailCooldown.onFailure(error);
      const authError = error as { code?: string; status?: number; message?: string };
      const code = authError.code ?? '';
      const detail = authError.message ?? '';
      const isRateLimit = authError.status === 429 || /rate.?limit/i.test(code) || /rate.?limit/i.test(detail);
      const message = code === 'email_address_not_authorized'
        ? tx('تعذر إرسال رسالة إلى هذا البريد. تواصل مع الدعم.', 'We could not send mail to this address. Please contact support.')
        : isRateLimit
          ? tx('انتظر قليلًا قبل طلب رسالة أخرى.', 'Please wait before requesting another email.')
          : /redirect/i.test(code) || /redirect.*not allowed/i.test(detail)
            ? tx('تعذر إكمال تسجيل الدخول. تواصل مع الدعم.', 'Could not complete sign-in. Please contact support.')
            : tx('تعذر إرسال الرابط. حاول مرة أخرى.', 'Could not send the link. Please try again.');
      setNotice({ kind: 'error', text: message });
    } finally {
      setSendingLink(false);
    }
  }

  async function signInAdminWithPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingLink || passwordCooldown.waiting) return;
    setSendingLink(true);
    setNotice(null);
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      window.location.reload();
    } catch (error) {
      passwordCooldown.onFailure(error);
      setNotice({ kind: 'error', text: authFailure(locale, error, tx('اسم الحساب أو كلمة المرور غير صحيحة. إذا لم تعيّن كلمة مرور، استخدم رابط الدخول بالبريد.', 'Account name/email or password is incorrect. If you have not set a password, use the email sign-in link.')) });
    } finally {
      setSendingLink(false);
    }
  }

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut();
    setAccess('signed-out');
    setUserId('');
    setUserEmail('');
    setView('stores');
    setPhotos(undefined);
    setHealth(null);
    setNotice(null);
  }

  async function saveAccountPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      setNotice({ kind: 'error', text: newPassword.length < 8 ? tx('كلمة المرور يجب أن تكون 8 أحرف على الأقل.', 'Password must be at least 8 characters.') : tx('كلمتا المرور غير متطابقتين.', 'Passwords do not match.') });
      return;
    }
    setPasswordBusy(true);
    setNotice(null);
    try {
      const { error } = await createSupabaseBrowserClient().auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNotice({ kind: 'success', text: tx('تم حفظ كلمة مرور حساب المدير.', 'Administrator password saved.') });
      setNewPassword('');
      setConfirmPassword('');
      setAccountSettingsOpen(false);
    } catch {
      setNotice({ kind: 'error', text: tx('تعذر حفظ كلمة المرور. حاول مرة أخرى.', 'Could not save the password. Try again.') });
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <main className="admin-shell" dir={ar ? 'rtl' : 'ltr'}>
      <aside className="admin-sidebar">
        <PageBrand locale={locale} subtitle={tx('إدارة المنصة', 'ADMINISTRATION')} />
        <div className="admin-user"><div className="admin-avatar">CC</div><div><b>{userEmail || <span className="cc-wordmark">CAIRO CLOTHES</span>}</b><small>{tx('مراجعة طلبات المحلات', 'Store application review')}</small></div></div>
        <div className="side-label">{tx('إدارة المنصة', 'PLATFORM')}</div>
        {access === 'admin' && <nav className="admin-section-nav" aria-label={tx('أقسام الإدارة', 'Administration sections')}>
          <button type="button" className={view === 'stores' ? 'side-link current' : 'side-link'} aria-pressed={view === 'stores'} onClick={() => setView('stores')}><Store size={17} />{tx('إدارة المحلات', 'Manage stores')}</button>
          <button type="button" className={view === 'complaints' ? 'side-link current' : 'side-link'} aria-pressed={view === 'complaints'} onClick={() => setView('complaints')}>{sections.complaints}</button>
          <button type="button" className={view === 'shoppers' ? 'side-link current' : 'side-link'} aria-pressed={view === 'shoppers'} onClick={() => setView('shoppers')}><Users size={17} />{tx('إدارة المتسوقين', 'Manage shoppers')}</button>
          {(['legal', 'search', 'campaign', 'health'] as const).map((item) => <button key={item} type="button" className={view === item ? 'side-link current' : 'side-link'} aria-pressed={view === item} onClick={() => setView(item)}>{sections[item]}</button>)}
        </nav>}
         <a className="side-link" href={`/${locale}`}>{tx('العودة إلى الموقع', 'Back to the website')}</a>
      </aside>
      <section className="admin-main">
        <header className="dash-header">
          <span><i className="status-dot"/> {tx('الإدارة', 'ADMINISTRATION')} <span className="slash">/</span> {access === 'admin' ? section : tx('دخول المدير', 'Admin sign-in')}</span>
          <div className="admin-header-actions">
            {userEmail && <span className="admin-email">{userEmail}</span>}
            {access === 'admin' && <button className="outline-btn" type="button" onClick={() => { setNotice(null); setAccountSettingsOpen(true); }}><Settings size={14}/>{tx('إعدادات الحساب', 'Account settings')}</button>}
            {access === 'admin' && <button className="outline-btn account-sign-out" type="button" onClick={signOut} aria-label={tx('تسجيل الخروج', 'Sign out')}><LogOut size={17}/>{tx('تسجيل الخروج', 'Sign out')}</button>}
          </div>
        </header>
        <div className="dash-content">
          <div className="eyebrow dark"><span/> {tx('مراجعة آمنة', 'SECURE REVIEW')}</div>
          <div className="dash-title-row"><div>
            <h1>{access === 'admin' ? section : tx('لوحة مدير الموقع', 'Site administration')}</h1>
            <p>{tx('إدارة حسابات المنصة ومراجعة طلبات المحلات.', 'Manage platform accounts and review store applications.')}</p>
          </div></div>

          {access === 'checking' && <p className="admin-state" role="status">{tx('جارٍ التحقق من صلاحية الحساب…', 'Checking account access…')}</p>}
          {access === 'not-configured' && <p className="admin-state is-error" role="alert">{tx('لوحة الإدارة غير متاحة في النسخة التجريبية.', 'Admin review is unavailable in the demo version.')}</p>}
          {access === 'signed-out' && (
            <section className="admin-auth-card">
              <ShieldAlert size={22}/>
              <h2>{tx('دخول مديري المنصة', 'Platform administrator sign-in')}</h2>
              <p>{tx('استخدم بريد حساب مدير موجود. لا يمكن إنشاء حساب مدير من هذه الصفحة.', 'Use an existing administrator account. This page cannot create administrator accounts.')}</p>
              <form className="admin-auth-form onboarding-form" onSubmit={signInAdminWithPassword}>
                <label>{tx('اسم الحساب أو البريد الإلكتروني', 'Account name or email')}<input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254}/></label>
                <label>{tx('كلمة المرور', 'Password')}<span className="auth-password-field"><input required type={showLoginPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)}/><button type="button" className="auth-password-toggle" onClick={() => setShowLoginPassword((value) => !value)} aria-label={showLoginPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showLoginPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label>
                {notice && <p className={`admin-state ${notice.kind === 'error' ? 'is-error' : 'is-success'}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
                <button className="primary-btn" type="submit" disabled={sendingLink || passwordCooldown.waiting}>{passwordCooldown.waiting ? passwordCooldown.label : sendingLink ? tx('جارٍ تسجيل الدخول…', 'Signing in…') : tx('تسجيل الدخول', 'Sign in')}</button>
                <button className="onboarding-text-button" type="button" disabled={sendingLink || !email.trim() || emailCooldown.waiting} onClick={() => void requestAdminLink()}>{emailCooldown.waiting ? emailCooldown.label : tx('الدخول برابط البريد للحسابات التي لا تملك كلمة مرور', 'Email sign-in link for accounts without a password')}</button>
              </form>
            </section>
          )}
          {access === 'verify' && (
            <div className="admin-auth-card">
              <p>{tx('أكّد رمز تطبيق المصادقة لفتح لوحة الإدارة.', 'Verify your authenticator code to open the dashboard.')}</p>
              <AdminAuthenticator key={userId} locale={locale} onVerified={() => window.location.reload()} />
              <button type="button" className="outline-btn" onClick={signOut}>{tx('تسجيل الخروج', 'Sign out')}</button>
            </div>
          )}
          {access === 'denied' && (
            <section className="admin-auth-card is-error">
              <ShieldAlert size={22}/>
              <h2>{tx('لا يملك هذا الحساب صلاحية الإدارة', 'This account is not an administrator')}</h2>
              <p>{tx('تواصل مع مسؤول الموقع لطلب الوصول.', 'Contact the site administrator to request access.')}</p>
              <button className="outline-btn" type="button" onClick={signOut}>{tx('استخدام حساب آخر', 'Use another account')}</button>
            </section>
          )}

          {access === 'admin' && (
            <>
              <AdminAuthenticator key={userId} locale={locale} />
              <AdminPhotoAlerts key={'photos-' + userId + photoRevision} locale={locale} onSnapshot={setPhotos} />
              {notice && !accountSettingsOpen && <p className={`admin-state ${notice.kind === 'error' ? 'is-error' : notice.kind === 'success' ? 'is-success' : ''}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
              {view === 'stores' && <StoreAdminPanel locale={locale} userId={userId} photos={photos} health={health}
                openHealth={() => setView('health')} refreshAlerts={() => {
                  setPhotos(undefined);
                  setPhotoRevision(value => value + 1);
                }} />}
              {view === 'shoppers' && <ShopperAdminPanel locale={locale} />}
              {view === 'complaints' && <ComplaintsInbox locale={locale} />}
              {view === 'health' && <AdminHealth locale={locale} onCheck={setHealth} />}
              {view === 'search' && <AdminSearchSettings locale={locale} />}
              {view === 'campaign' && <HomeCampaignEditor key={userId} locale={locale} />}
              {view === 'legal' && <LegalAdminPanel key={userId} locale={locale} />}
            </>
          )}
         </div>
      </section>
      {accountSettingsOpen && <div className="modal-backdrop" onClick={() => { if (!passwordBusy) setAccountSettingsOpen(false); }}><form className="product-modal merchant-product-form account-password-form onboarding-form" onSubmit={saveAccountPassword} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-close" aria-label={tx('إغلاق', 'Close')} onClick={() => setAccountSettingsOpen(false)}>×</button><div className="eyebrow dark"><span/> {tx('إعدادات الحساب', 'ACCOUNT SETTINGS')}</div><EmailPreference locale={locale}/><h2>{tx('إضافة أو تغيير كلمة المرور', 'Add or change password')}</h2><p>{tx('أدخل كلمة مرور من 8 أحرف على الأقل لتسجيل الدخول إلى حساب المدير.', 'Set a password of at least 8 characters for your administrator account.')}</p><label>{tx('كلمة المرور الجديدة', 'New password')}<span className="auth-password-field"><input required type={showNewPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)}/><button type="button" className="auth-password-toggle" onClick={() => setShowNewPassword((value) => !value)} aria-label={showNewPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showNewPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label><label>{tx('تأكيد كلمة المرور', 'Confirm password')}<span className="auth-password-field"><input required type={showConfirmPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}/><button type="button" className="auth-password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? tx('إخفاء كلمة المرور', 'Hide password') : tx('إظهار كلمة المرور', 'Show password')}>{showConfirmPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label>{notice && <div className={`onboarding-message ${notice.kind}`} role="alert">{notice.text}</div>}<button className="primary-btn" type="submit" disabled={passwordBusy}>{passwordBusy ? tx('جارٍ الحفظ…', 'Saving…') : tx('حفظ كلمة المرور', 'Save password')}</button></form></div>}
    </main>
  );
}
