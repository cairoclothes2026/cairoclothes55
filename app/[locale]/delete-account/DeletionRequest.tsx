'use client';

import { useState, useSyncExternalStore, type FormEvent } from 'react';
import styles from './request.module.css';

const subscribe = () => () => {};
const ready = () => true;
const waiting = () => false;
const roles = {
  ar: { shopper: 'متسوق', merchant: 'تاجر', unknown: 'غير متأكد' },
  en: { shopper: 'Shopper', merchant: 'Merchant', unknown: 'Not sure' },
};
type Props = { locale: 'ar' | 'en'; support: string; subject: string };

export function prepareDraft({ locale, support, subject }: Props, address: string, type: string) {
  const email = address.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
      (type !== 'shopper' && type !== 'merchant' && type !== 'unknown')) return null;
  const role = roles[locale][type];
  const body = locale === 'ar'
    ? `أطلب حذف حسابي في كايرو كلوثز بعد التحقق من ملكيته.\nالبريد المسجّل هو ${email}\nنوع الحساب هو ${role}.\nأرجو إبلاغي بخطوات التحقق وحالة الطلب.`
    : `Please delete my Cairo Clothes account after verifying ownership.\nMy registered email is ${email}\nAccount type — ${role}\nPlease reply with verification steps and the status of my request.`;
  return { body, href: `mailto:${support}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}` };
}

export function DeletionRequest(props: Props) {
  const hydrated = useSyncExternalStore(subscribe, ready, waiting);
  const [draft, setDraft] = useState<ReturnType<typeof prepareDraft>>(null);
  const ar = props.locale === 'ar';
  const options = roles[props.locale];
  // Render the server's direct support link even when scripting is unavailable.
  // Controls have IDs only, so no address can be serialized into the page URL.
  if (!hydrated) return null;
  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const address = fields.namedItem('deletion-email') as HTMLInputElement;
    const type = fields.namedItem('deletion-role') as HTMLSelectElement;
    setDraft(prepareDraft(props, address.value, type.value));
  }
  return (
    <form id="deletion-request" className={styles.request} autoComplete="off" aria-labelledby="deletion-label"
      onSubmit={preview} onChange={() => setDraft(null)} onReset={() => setDraft(null)}>
      <h3 id="deletion-label">{ar ? 'جهّز مسودة طلب الحذف' : 'Draft a deletion request'}</h3>
      <p>{ar ? 'البيانات تظل على جهازك حتى تختار فتح تطبيق البريد. راجع الرسالة وأرسلها بنفسك.'
        : 'The details stay on this device until you open your email app. Review and send the message yourself.'}</p>
      <label htmlFor="deletion-email">{ar ? 'البريد المسجّل بالحساب' : 'Registered email address'}</label>
      <input type="email" dir="ltr" id="deletion-email" required maxLength={254} autoCapitalize="none" spellCheck={false} />
      <label htmlFor="deletion-role">{ar ? 'نوع الحساب' : 'Account type'}</label>
      <select id="deletion-role" defaultValue="" required>
        <option value="" disabled>{ar ? 'اختر نوع الحساب' : 'Choose an account type'}</option>
        <option value="shopper">{options.shopper}</option>
        <option value="merchant">{options.merchant}</option>
        <option value="unknown">{options.unknown}</option>
      </select>
      <div className={styles.actions}>
        <button type="submit">{ar ? 'معاينة الرسالة' : 'Preview message'}</button>
        <button type="reset">{ar ? 'مسح الحقول' : 'Clear form'}</button>
      </div>
      <div role="status" aria-live="polite">
        {draft && <div id="deletion-draft" className={styles.draft}>
          <p>{ar ? 'المسودة جاهزة. لم يُرسل أي طلب.' : 'Draft ready. No request has been sent.'}</p>
          <p className={styles.message}>{draft.body}</p>
          <a href={draft.href} data-draft-link="">{ar ? 'فتح المسودة في تطبيق البريد' : 'Open draft in email app'}</a>
          <p>{ar ? 'لو التطبيق ما فتحش، انسخ الرسالة وأرسلها للعنوان أعلاه. تابع الطلب بالرد على نفس الرسالة.'
            : 'If the app does not open, copy the message to the address above. Follow up in the same email thread.'}</p>
        </div>}
      </div>
    </form>
  );
}
