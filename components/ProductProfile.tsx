'use client';

import { WhatsAppLink } from './WhatsAppLink';
import { StoreDirections } from './StoreDirections';
import { storeContactAction, storeContactNumber, whatsappNumber } from '@/lib/whatsapp';
import { homePath } from '@/lib/home-path';
import { ReportListing } from './ReportListing';
import { PageBrand } from '@/components/PageBrand';
import { CatalogImage } from '@/components/CatalogImage';
import { DemoNotice } from '@/components/home/HomeSections';
import { useCatalog } from '@/lib/catalog-client';
import { CatalogRetry } from './CatalogRetry';
import type { CatalogData, Locale } from '@/lib/catalog';
import { formatNumber, salePrice } from '@/lib/number-format';
import { productFacts } from '@/lib/product-facts';
import { purchaseGuidance } from '@/lib/structured-catalog';

export function ProductProfile({ locale, id, initialCatalog = null }: { locale: Locale; id: string; initialCatalog?: CatalogData | null }) {
  const ar = locale === 'ar';
  const {data: catalog, error, loading, retry} = useCatalog(initialCatalog, `product:${id}`);
  const isDemo = catalog?.source === 'demo';
  const product = catalog?.products.find((item) => item.id === id);
  const store = product && catalog?.stores.find((item) => item.id === product.storeId);
  const area = store && catalog?.areas.find((item) => item.id === store.areaId);
  const discount = Number(product?.discountPercent ?? 0);
  const currentPrice = product ? salePrice(product.price, discount) : 0;
  const name = product && (product[locale] || product[ar ? 'en' : 'ar']);
  const description = product && (ar ? product.descriptionAr : product.descriptionEn);
  const summary = product && productFacts(product, locale).summary;
  // Earlier listings already use the attribute summary as the description above the price.
  const facts = summary !== description?.trim() ? summary : undefined;
  const address = store && (ar ? store.addressAr || store.addressEn : store.addressEn || store.addressAr);
  const phone = storeContactNumber(store?.phone ?? '');
  const hasWhatsApp = Boolean(whatsappNumber(store?.whatsapp ?? ''));
  const updated = product?.updatedAt && Number.isFinite(Date.parse(product.updatedAt)) ? product.updatedAt : null;
  const category = product && (ar
    ? product.category === 'men' ? 'ملابس رجالي' : product.category === 'women' ? 'ملابس نسائي' : 'ملابس أطفال'
    : product.category === 'men' ? 'Menswear' : product.category === 'women' ? 'Womenswear' : 'Kidswear');

  const currency = ar ? 'ج.م' : 'EGP';
  const price = product && <>
    {discount > 0 && <del>{formatNumber(product.price, locale)} {currency}</del>}
    <strong>{formatNumber(currentPrice, locale)} {currency}</strong>
  </>;

  return (
    <>
      <DemoNotice locale={locale} isDemo={isDemo} />
      <div className="store-page product-profile-page" dir={ar ? 'rtl' : 'ltr'}>
        <header className="store-page-header">
          <PageBrand locale={locale} />
          <a href={`/${locale}/stores`}>{ar ? 'دليل المحلات' : 'Store directory'}</a>
        </header>

        {loading && <p className="cc-data-message" role="status">{ar ? 'جارٍ تحميل القطعة…' : 'Loading item…'}</p>}
        {error && <CatalogRetry ar={ar} retry={retry} resource="product" />}
        {catalog && (!product || !store) && (
          <main className="directory">
            <h1>{ar ? 'لم نعثر على هذا المنتج' : 'Product not found'}</h1>
            <a className="visit-button" href={`/${locale}/stores`}>{ar ? 'العودة إلى دليل المحلات' : 'Back to the store directory'}</a>
          </main>
        )}

        {product && store && name && (
          <main className="cc-product-page">
            <a className="cc-product-back" href={`/${locale}/stores/${encodeURIComponent(store.slug)}`}>← {ar ? `العودة إلى ${store.ar}` : `Back to ${store.en}`}</a>
            <article className="cc-product-detail">
              <figure className="cc-product-detail-photo">
                <CatalogImage productId={product.id} image={product.image} width={1000} height={750} alt={name} loading="eager" priority />
                {discount > 0 && <span className="cc-discount-ribbon" data-high-discount={discount > 30 || undefined} aria-label={ar ? `خصم ${formatNumber(discount, locale)}٪` : `${discount}% OFF`}>{ar ? `خصم ${formatNumber(discount, locale)}٪` : `${discount}% OFF`}</span>}
              </figure>
              <section className="cc-product-detail-info">
                <p className="cc-product-category">{category}</p>
                <h1>{name}</h1>
                {description && <p className="cc-product-description">{description}</p>}

                <div className="cc-product-detail-price">{price}</div>

                <div className="cc-product-detail-section">
                  <h2>{ar ? 'ما المقاسات التي ذكرها المحل؟' : 'Which sizes did the store list?'}</h2>
                  {product.sizes.length > 0
                    ? <div className="cc-product-sizes">{product.sizes.map((size) => <span key={size}><bdi>{size}</bdi></span>)}</div>
                    : <p>{ar ? 'لم يحدد المحل المقاسات.' : 'The store has not listed sizes.'}</p>}
                </div>

                {updated && <p>{ar ? 'آخر تحديث لهذه القطعة' : 'Last updated for this item'} · <time dateTime={updated}>{new Intl.DateTimeFormat(locale, { timeZone: 'Africa/Cairo', dateStyle: 'long', timeStyle: 'short' }).format(new Date(updated))}</time> ({ar ? 'توقيت القاهرة' : 'Cairo time'})</p>}
                <p className={`cc-product-availability ${product.available ? 'is-available' : 'is-unavailable'}`}>
                  {product.available ? (ar ? 'متاح حسب آخر تحديث' : 'Available per latest update') : (ar ? 'غير متاح حاليًا' : 'Currently unavailable')}
                </p>

                <div className="cc-product-store">
                  <h2>{product.available
                    ? (ar ? 'أين أشتري هذه القطعة؟' : 'Where can I buy this item?')
                    : (ar ? 'أي محل يعرض هذه القطعة؟' : 'Which store listed this item?')}</h2>
                  <b>{ar ? store.ar : store.en}</b>
                  {(area?.[locale] || address) && <p>{[area?.[locale], address].filter(Boolean).join(' · ')}</p>}
                  <p>{purchaseGuidance(product.available, locale)}</p>
                  <div className="cc-product-store-actions">
                    <WhatsAppLink showUnavailable number={store.whatsapp} phone={phone} product={product} locale={locale} />
                    {hasWhatsApp && phone && <a className="cc-product-store-link" href={`tel:${phone}`}>{ar ? 'اتصل بالمحل' : 'Call store'}</a>}
                    <StoreDirections store={store} locale={locale} />
                    <a className="cc-product-store-link" href={`${homePath(locale)}?compare=${encodeURIComponent(product.id)}#discover`}>
                      {ar ? 'قارن بقطعة ثانية' : 'Compare with another item'}
                    </a>
                    <a className="cc-product-store-link" href={`/${locale}/stores/${encodeURIComponent(store.slug)}`}>{ar ? 'صفحة المحل' : 'Store page'} →</a>
                  </div>
                </div>
                {facts && (
                  <div className="cc-product-detail-section">
                    <h2>{ar ? 'ما مواصفات القطعة؟' : 'What are the item details?'}</h2>
                    <p>{facts}</p>
                  </div>
                )}
                <ReportListing key={product.id} id={product.id} kind="product" name={name} path={`/${locale}/products/${product.id}`} locale={locale} />
              </section>
            </article>
          </main>
        )}
        {product && store && name && storeContactAction(store.whatsapp, phone, locale, product) && (
          <aside className="cc-product-bar" aria-label={ar ? 'السعر والتواصل مع المحل' : 'Price and store contact'}>
            <p>{price}</p>
            <WhatsAppLink compact shortLabel={ar ? 'راسل المحل' : 'Message store'} number={store.whatsapp} phone={phone} product={product} locale={locale} />
          </aside>
        )}
      </div>
    </>
  );
}
