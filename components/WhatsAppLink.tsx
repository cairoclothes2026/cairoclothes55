import { storeContactAction, type ContactProduct } from '@/lib/whatsapp';
import type { Locale } from '@/lib/catalog';

type Props = {
  number?: string;
  phone?: string;
  product?: ContactProduct;
  locale: Locale;
  compact?: boolean;
  shortLabel?: string;
  showUnavailable?: boolean;
};

export function WhatsAppLink({ number, phone, product, locale, compact = false, shortLabel, showUnavailable = false }: Props) {
  const action = storeContactAction(number, phone, locale, product);
  const ar = locale === 'ar';
  if (!action) return showUnavailable ? (
    <div className="cc-whatsapp-unavailable">
      <small>{ar ? 'لم يضف المحل رقمًا للتواصل بعد.' : 'The store has not listed a contact number yet.'}</small>
    </div>
  ) : null;
  const item = product ? ' · ' + product[locale] : '';
  if (action.kind === 'phone') {
    const call = ar ? 'اتصل بالمحل' : 'Call store';
    return <a className="cc-whatsapp" href={action.href} aria-label={call + item}>{call}</a>;
  }
  const full = ar ? 'راسل المحل على واتساب' : 'Message the store on WhatsApp';
  const short = shortLabel ?? (ar ? 'واتساب' : 'WhatsApp');
  const label = (compact && shortLabel ? short + ' · ' : '') + full + item;
  return <a className="cc-whatsapp" href={action.href} target="_blank" rel="noopener noreferrer"
    aria-label={label + (ar ? ' (يفتح في نافذة جديدة)' : ' (opens in a new tab)')}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20.9 11.7a9 9 0 0 1-13.4 7.9L3 21l1.4-4.4A9 9 0 1 1 20.9 11.7Z"/><path d="m8.3 7.3 1.2-.1 1 2.4-.9 1.1a7 7 0 0 0 3.5 3.2l1.1-1.3 2.2 1c.6 2.3-1.9 3.2-3.7 2.4-2.8-1.1-6.3-4.1-5.6-7 .2-.8.6-1.4 1.2-1.7Z" fill="currentColor" stroke="none"/></svg>
    <span className={compact ? 'whatsapp-full-label' : undefined}>{full}</span>
    {compact && <span className="whatsapp-short-label">{short}</span>}
  </a>;
}
