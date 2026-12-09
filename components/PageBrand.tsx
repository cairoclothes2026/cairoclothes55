import { homePath } from '@/lib/home-path';
import type { Locale } from '@/lib/catalog';
import { BrandSignature } from '@/components/BrandSignature';

export function PageBrand({ locale, subtitle }: { locale: Locale; subtitle?: string }) {
  return (
    <a className="brand brand-page" href={homePath(locale)} aria-label={subtitle ? `Cairo Clothes · ${subtitle}` : 'Cairo Clothes'}>
      <BrandSignature caption={subtitle ?? (locale === 'ar' ? 'العالم أقرب مما تتخيل' : 'Discover local. Choose well.')} />
    </a>
  );
}
