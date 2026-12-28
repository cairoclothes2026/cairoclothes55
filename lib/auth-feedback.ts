import type { Locale } from './catalog';

export function normalizeEmailCode(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - '٠'.charCodeAt(0)))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - '۰'.charCodeAt(0)))
    .replace(/\D/g, '')
    .slice(0, 10);
}

// The visual OTP slots are optional. Protect send/verify even when the
// enhancement fails to load or two clicks arrive before the next render.
export function createEmailCodeGuard() {
  let pending = false;
  let resendAfter = 0;
  return {
    begin(action: 'send' | 'verify') {
      if (pending) return 'busy';
      if (action === 'send' && Date.now() < resendAfter) return 'wait';
      pending = true;
      return 'ready';
    },
    finish(sent = false) {
      if (sent) resendAfter = Date.now() + 60_000;
      pending = false;
    },
  };
}

export function isAuthRateLimit(reason: unknown) {
  if (!reason || typeof reason !== 'object') return false;
  const { code, status } = reason as { code?: unknown; status?: unknown };
  return status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit';
}

// Returned only after the password was accepted, so it does not reveal who has an account.
export function isEmailUnconfirmed(reason: unknown) {
  return !!reason && typeof reason === 'object' && (reason as { code?: unknown }).code === 'email_not_confirmed';
}

// Expose a useful retry action without echoing an email or the provider's raw response.
export function authFailure(locale: Locale, reason: unknown, fallback: string) {
  if (isAuthRateLimit(reason)) {
    return locale === 'ar'
      ? 'طلبات كثيرة في وقت قصير. انتظر قليلًا ثم أعد المحاولة.'
      : 'Too many requests. Wait a little, then try again.';
  }
  if (isEmailUnconfirmed(reason)) {
    return locale === 'ar'
      ? 'لم تؤكد بريدك الإلكتروني بعد. افتح رابط التأكيد في رسالة التسجيل، وافحص البريد غير المرغوب فيه.'
      : 'Your email is not confirmed yet. Open the confirmation link in your sign-up email, and check your spam folder.';
  }
  if (reason && typeof reason === 'object') {
    if ('code' in reason && reason.code === 'otp_expired') {
      return locale === 'ar'
        ? 'الرمز غير صالح أو انتهت صلاحيته. اطلب رمزًا جديدًا واستخدم آخر رسالة وصلتك.'
        : 'This code is invalid or expired. Request a new one and use the latest email.';
    }
    const { status, name } = reason as { status?: number; name?: string };
    if (status === 0 || (typeof status === 'number' && status >= 500) || name === 'AuthRetryableFetchError') {
      return locale === 'ar'
        ? 'تعذّر الاتصال بخدمة الحسابات. تحقّق من اتصالك وأعد المحاولة.'
        : 'We could not reach the account service. Check your connection and try again.';
    }
  }
  return fallback;
}

export function registrationEmailNotice(locale: Locale) {
  return locale === 'ar'
    ? 'افحص بريدك لإكمال التسجيل. إذا كان لديك حساب بالفعل، سجّل الدخول أو اطلب رابط استعادة كلمة المرور.'
    : 'Check your email to finish signing up. If you already have an account, sign in or request a password reset.';
}
