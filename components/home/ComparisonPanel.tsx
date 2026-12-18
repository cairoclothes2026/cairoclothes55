import { t, type Product, type Store, type Locale } from '@/lib/catalog';
import { salePrice, numberLocale } from '@/lib/number-format';
import { ProductLink } from '../ProductLink';
import { WhatsAppLink } from '../WhatsAppLink';

type Props = {
  compare: string[];
  productById: (id: string) => Product;
  storeById: (id: string) => Store;
  areaName: (id: string) => string;
  locale: Locale;
  isDemo: boolean;
  categoryLabels: Record<Product['category'], Record<Locale, string>>;
};

export function ComparisonPanel({ compare, productById, storeById, areaName, locale, isDemo, categoryLabels }: Props) {
  const ar = locale === 'ar';
  const nf = new Intl.NumberFormat(numberLocale(locale));
  const money = (n: number) => nf.format(n) + (ar ? ' ج.م' : ' EGP');
  return (
    <div id="cc-comparison" className="cc-compare-panel">
      <div className="cc-compare-scroll" role="region" tabIndex={0} aria-label={t(locale, 'جدول المقارنة', 'Comparison table')}>
        <table>
          <caption className="cc-sr">{t(locale, 'مقارنة القطع المختارة', 'Comparison of selected pieces')}</caption>
          <thead>
            <tr>
              <td />
              {compare.map((id) => <th scope="col" key={id}><ProductLink href={`/${locale}/products/${id}`}>{productById(id)[locale]}</ProductLink></th>)}
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row">{t(locale, 'السعر', 'Price')}</th>{compare.map((id) => { const product = productById(id); const discount = product.discountPercent ?? 0; return <td key={id}>{discount > 0 ? <><del>{money(product.price)}</del><br/>{money(salePrice(product.price, discount))}</> : money(product.price)}</td>; })}</tr>
            <tr><th scope="row">{t(locale, 'الفئة', 'Category')}</th>{compare.map((id) => <td key={id}>{ar ? categoryLabels[productById(id).category].ar : categoryLabels[productById(id).category].en}</td>)}</tr>
            <tr><th scope="row">{t(locale, 'المحل', 'Store')}</th>{compare.map((id) => { const s = storeById(productById(id).storeId); return <td key={id}><a href={`/${locale}/stores/${s.slug}`}>{ar ? s.ar : s.en}</a></td>; })}</tr>
            <tr><th scope="row">{t(locale, 'المنطقة', 'Area')}</th>{compare.map((id) => <td key={id}>{areaName(productById(id).areaId)}</td>)}</tr>
            <tr><th scope="row">{t(locale, 'المقاسات', 'Sizes')}</th>{compare.map((id) => <td key={id} dir="ltr" className="cc-ltr-cell">{productById(id).sizes.join(' · ') || '—'}</td>)}</tr>
            <tr><th scope="row">{t(locale, 'التوفر', 'Availability')}</th>{compare.map((id) => <td key={id}>{productById(id).available ? t(locale, 'متاح حسب آخر تحديث', 'Available per latest update') : t(locale, 'غير متاح', 'Unavailable')}</td>)}</tr>
            <tr><th scope="row">{t(locale, 'عرض المحل', 'Store offer')}</th>{compare.map((id) => { const o = productById(id).offer; return <td key={id}>{o ? isDemo ? (ar ? `خصم ${nf.format(o)}٪` : `${o}% off`) : t(locale, 'عرض من المحل', 'Store offer') : '—'}</td>; })}</tr>
            <tr>
              <th scope="row">{t(locale, 'التواصل', 'Contact')}</th>
              {compare.map(id => {
                const product = productById(id);
                const shop = storeById(product.storeId);
                return <td key={id}><WhatsAppLink showUnavailable locale={locale} compact product={product} number={shop.whatsapp} phone={shop.phone} shortLabel={t(locale, 'راسل المحل', 'Message')} /></td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
