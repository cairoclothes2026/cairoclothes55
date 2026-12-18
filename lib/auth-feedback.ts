import type { Locale } from './catalog';

export function isAuthRateLimit(reason: unknown) {
  if (!reason || typeof reason !== 'object') return false;
  const { code, status } = reason as { code?: unknown; status?: unknown };
  return status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit';
}

// Expose a useful retry action without echoing an email or the provider's raw response.
export function authFailure(locale: Locale, reason: unknown, fallback: string) {
  if (isAuthRateLimit(reason)) {
    return locale === 'ar'
      ? 'طلبات كثيرة في وقت قصير. انتظر قليلًا ثم أعد المحاولة.'
      : 'Too many requests. Wait a little, then try again.';
  }
  if (reason && typeof reason === 'object') {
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
