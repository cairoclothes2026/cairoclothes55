import { MapPin } from 'lucide-react';
import type { Locale, Store } from '@/lib/catalog';

type Address = Pick<Store, 'addressAr' | 'addressEn'>;

export function StoreAddress({ locale, area, store }: { locale: Locale; area?: string; store?: Address }) {
  const ar = locale === 'ar';
  const street = (ar ? store?.addressAr : store?.addressEn)?.trim()
    || store?.addressAr?.trim() || store?.addressEn?.trim();
  const address = [street, area && !street?.toLowerCase().includes(area.toLowerCase()) ? area : null]
    .filter(Boolean).join(ar ? '، ' : ', ');
  if (!address) return null;
  return (
    <p className="cc-directory-address">
      <MapPin size={15} aria-hidden="true" />
      <bdi className="cc-full-address" title={address}>{address}</bdi>
    </p>
  );
}
