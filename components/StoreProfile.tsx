'use client';

import { ProductLink } from './ProductLink';
import { WhatsAppLink } from './WhatsAppLink';
import { StoreDirections } from './StoreDirections';
import { storeContactNumber } from '@/lib/whatsapp';
import { ReportListing } from './ReportListing';
import { PageBrand } from '@/components/PageBrand';
import { DemoNotice } from '@/components/home/HomeSections';
import { CatalogImage } from '@/components/CatalogImage';
import '@/components/home/home.css';
import { useCatalog } from '@/lib/catalog-client';
import type { CatalogData, Locale } from '@/lib/catalog';
import { formatNumber, salePrice } from '@/lib/number-format';

export function StoreProfile({ locale, slug, initialCatalog = null }: { locale: Locale; slug: string; initialCatalog?: CatalogData | null }) {
  const ar = locale === 'ar';
  const { data: catalog, loading, error, retry } = useCatalog(initialCatalog, `store:${slug}`);
  const isDemo = catalog?.source === 'demo';
  const store = catalog?.stores.find((item) => item.slug === slug);
  const area = store && catalog?.areas.find((item) => item.id === store.areaId);
  const phone = storeContactNumber(store?.phone ?? '');
  const address = store && (ar ? store.addressAr || store.addressEn : store.addressEn || store.addressAr);
  const storeProducts = store ? catalog?.products.filter((item) => item.storeId === store.id) ?? [] : [];
  const cover = storeProducts.find(item => item.image === store?.image);

  return (
    <>
      <DemoNotice locale={locale} isDemo={isDemo} />
      <div className="store-page" dir={ar ? 'rtl' : 'ltr'}>
        <header className="store-page-header"><PageBrand locale={locale} /><a href={`/${locale}/stores`}>{ar ? 'دليل المحلات' : 'Store directory'}</a></header>
        {loading && <p className="cc-data-message" role="status">{ar ? 'جارٍ تحميل ملف المحل…' : 'Loading store profile…'}</p>}
        {error && <p className="cc-data-message is-error" role="alert">
          {ar ? 'تعذر تحميل بيانات المحل.' : 'We could not load this store.'}
          {' '}<button type="button" className="visit-button" onClick={retry}>{ar ? 'إعادة المحاولة' : 'Retry'}</button>
        </p>}
        {!loading && !error && !store && <main className="directory"><h1>{ar ? 'لم نعثر على هذا المحل' : 'Store not found'}</h1><a className="visit-button" href={`/${locale}/stores`}>{ar ? 'العودة إلى دليل المحلات' : 'Back to the directory'}</a></main>}
        {store && (
          <main className="store-profile">
            <div className="store-cover"><CatalogImage productId={cover?.id} image={store.image} width={1400} height={933} alt={ar ? store.ar : store.en} loading="eager" priority /></div>
            <div className="store-profile-body">
              <div>
                <div className="eyebrow dark"><span/> {ar ? 'دليل المحلات' : 'STORE DIRECTORY'}</div>
                <h1><bdi>{store[locale]}</bdi></h1>
                <p>{ar ? store.descriptionAr : store.descriptionEn}</p>
                <span>{ar ? `${store.products} قطعة` : `${store.products} pieces`}{area && ' · ' + area[locale]}</span>
                <ReportListing key={store.id} id={store.id} kind="store" name={store[locale]} path={`/${locale}/stores/${store.slug}`} locale={locale} />
                {address && <p className="store-address">⌖ {address}</p>}
                <WhatsAppLink showUnavailable={!phone} number={store.whatsapp} locale={locale} />
                {phone && <p className="store-address">
                  <a href={`tel:${phone}`}>{ar ? 'اتصل بالمحل' : 'Call store'} <bdi dir="ltr">{phone}</bdi></a>
                </p>}
              </div>
              <StoreDirections store={store} locale={locale} />
            </div>
            <section className="store-products" aria-labelledby="store-products-title">
              <h2 id="store-products-title">{ar ? 'اختيارات المحل' : 'From this store'}</h2>
              {storeProducts.length > 0 && <p>{ar ? 'تأكّد من توفّر القطعة قبل زيارتك.' : 'Confirm availability before visiting.'}</p>}
              <div className="simple-product-grid">
                {storeProducts.map((product) => {
                  const discount = product.discountPercent ?? 0;
                  const currency = ar ? 'ج.م' : 'EGP';
                  return (
                    <div key={product.id} className="simple-product">
                      <ProductLink className="product-image-link" href={`/${locale}/products/${product.id}`} aria-label={ar ? `تفاصيل ${product.ar}` : `Details for ${product.en}`}>
                        <CatalogImage image={product.image} width={500} height={375} alt={product[locale]} />
                      </ProductLink>
                      {discount > 0 && <em className="cc-discount-ribbon" data-high-discount={discount > 30 || undefined}>
                        {ar ? `خصم ${formatNumber(discount, locale)}٪` : `${discount}% OFF`}
                      </em>}
                      <b><bdi>{product[locale]}</bdi></b>
                      <span>
                        {discount > 0 && <del>{formatNumber(product.price, locale)} {currency}</del>}{' '}
                        <strong>{formatNumber(salePrice(product.price, discount), locale)} {currency}</strong>
                        {' · '}{product.available ? (ar ? 'متاح حسب آخر تحديث' : 'Available per latest update') : (ar ? 'غير متاح' : 'Unavailable')}
                      </span>
                      {product.sizes.length > 0 && <span>{ar ? 'المقاسات' : 'Sizes'} · <bdi>{product.sizes.join(' · ')}</bdi></span>}
                      <WhatsAppLink product={product} number={store.whatsapp} phone={phone} locale={locale} />
                      <StoreDirections store={store} locale={locale} className="product-location-link" />
                    </div>
                  );
                })}
              </div>
              {storeProducts.length === 0 && <p className="cc-data-message" role="status">{ar ? 'لا توجد منتجات منشورة لهذا المحل حاليًا.' : 'This store has no published products right now.'}</p>}
            </section>
            {store.offer && <aside className="store-offers"><div><div className="eyebrow dark"><span/> {ar ? 'ميزة إضافية من المحل' : 'OPTIONAL IN-STORE OFFER'}</div><h3>{ar ? store.offer.titleAr : store.offer.titleEn}</h3><p>{ar ? store.offer.descriptionAr : store.offer.descriptionEn}</p></div><code>{store.offer.code}</code></aside>}
          </main>
        )}
      </div>
    </>
  );
}
