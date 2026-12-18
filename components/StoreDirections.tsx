import type { Locale, Store } from '@/lib/catalog';
import { parseMapLocation } from '@/lib/map-location';

type Props = {
  store: Store;
  locale: Locale;
  className?: string;
};

export function StoreDirections({ store, locale, className = 'visit-button' }: Props) {
  const ar = locale === 'ar';
  const address = (ar ? store.addressAr : store.addressEn)?.trim()
    || (ar ? store.addressEn : store.addressAr)?.trim();
  const pin = parseMapLocation(store.locationUrl);
  if (!pin && !address) return null;
  const href = pin || `https://maps.google.com/?q=${encodeURIComponent(address)}`;
  const label = pin
    ? (ar ? 'موقع المحل' : 'Store location')
    : (ar ? 'ابحث عن العنوان على الخريطة' : 'Find address on map');
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer"
      aria-label={label + ' · ' + store[locale] + (ar ? ' (يفتح في نافذة جديدة)' : ' (opens in a new tab)')}>
      <span aria-hidden="true">⌖</span> {label} <span aria-hidden="true">↗</span>
    </a>
  );
}
