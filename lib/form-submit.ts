import type { FormEvent } from 'react';

export function storeFormIssue(response: Response, locale: 'ar' | 'en') {
  if (response.status === 413) return locale === 'ar'
    ? 'بيانات الطلب أكبر من المسموح. اختصر النص وأعد المحاولة.'
    : 'This form is too large. Shorten the text and try again.';
  if (response.status !== 429) return null;
  const seconds = Number(response.headers.get('Retry-After'));
  if (Number.isInteger(seconds) && seconds > 0 && seconds <= 60) {
    return locale === 'ar' ? `طلبات متتالية كثيرة. أعد المحاولة بعد ${seconds} ثانية.`
      : `Too many requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
  }
  return locale === 'ar' ? 'طلبات متتالية كثيرة. انتظر قليلًا وأعد المحاولة.' : 'Too many requests. Please try again shortly.';
}

// React's pending state may not have painted yet when another submit arrives.
// Scope the lock to the actual form so unrelated panels still work.
const pending = new WeakSet<HTMLFormElement>();

export async function submitOnce(
  event: FormEvent<HTMLFormElement>,
  save: (event: FormEvent<HTMLFormElement>) => Promise<void>,
) {
  event.preventDefault();
  const form = event.currentTarget;
  if (pending.has(form)) return;
  pending.add(form);
  try {
    await save(event);
  } finally {
    pending.delete(form);
  }
}

// Report cross-field errors at the input, with the same native UI used for
// required fields. Don't leave a stale constraint if the other field changes.
export function reportFieldError(form: HTMLFormElement, selector: string, message: string) {
  const control = form.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
  if (!control || !control.isConnected || control.disabled) return;
  control.focus();
  control.setCustomValidity(message);
  control.reportValidity();
  control.setCustomValidity('');
}
