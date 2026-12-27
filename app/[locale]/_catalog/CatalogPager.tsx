import type { Locale } from '@/lib/catalog';

type Props = {
  locale: Locale; page: number; pages: number; label: string;
  href: (page: number) => string;
};

export function CatalogPager({ locale, page, pages, label, href }: Props) {
  if (pages < 2) return null;
  const ar = locale === 'ar';
  return (
    <nav aria-label={label} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBlock: 24 }}>
      {page > 1 && <a className="visit-button" rel="prev" href={href(page - 1)}>{ar ? 'السابق' : 'Previous'}</a>}
      <span aria-current="page">{ar ? `صفحة ${page} من ${pages}` : `Page ${page} of ${pages}`}</span>
      {page < pages && <a className="visit-button" rel="next" href={href(page + 1)}>{ar ? 'التالي' : 'Next'}</a>}
    </nav>
  );
}
