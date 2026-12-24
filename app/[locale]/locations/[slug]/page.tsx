import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import type { Locale } from '@/lib/catalog';
import { getPublicCatalog } from '@/lib/catalog-server';
import { salePrice } from '@/lib/number-format';
import { homePath } from '@/lib/home-path';
import { absoluteSiteUrl, catalogMetadata, shouldIndexPage } from '@/lib/site-seo';
import { JsonLd } from '@/components/JsonLd';
import { PageBrand } from '@/components/PageBrand';
import { CatalogImage } from '@/components/CatalogImage';

type PageProps = { params: Promise<{ locale: string; slug: string }> };

const locationView = cache(async (locale: Locale, slug: string) => {
  const catalog = await getPublicCatalog();
  const area = catalog?.areas.find(item => item.id === slug);
  if (catalog && !area) notFound();
  const stores = catalog?.stores.filter(s => s.areaId === slug) ?? [];
  const products = catalog?.products.filter(p => p.areaId === slug) ?? [];
  const ar = locale === 'ar';
  const areaName = area?.[locale] ?? (ar ? 'القاهرة' : 'Cairo');
  const title = ar ? `ملابس في ${areaName}` : `Clothing in ${areaName}`;
  const description = ar
    ? `اكتشف محلات الملابس في ${areaName}، وقارن أسعار القطع المنشورة وتعرّف على عناوين المحلات قبل زيارتها.`
    : `Find clothing stores in ${areaName}, compare listed prices and check the store locations before visiting.`;
  return {
    locale, ar, catalog, stores, products, areaName, title, description,
    path: `/locations/${encodeURIComponent(slug)}`,
    index: shouldIndexPage(catalog, stores.length > 0 || products.length > 0),
  } as const;
});

async function readLocation({ params }: PageProps) {
  const { locale, slug } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  return locationView(locale, slug);
}

export async function generateMetadata(props: PageProps) {
  return catalogMetadata(await readLocation(props));
}

export default async function LocationPage(props: PageProps) {
  const { locale, ar, catalog, stores, products, areaName, title, description, path, index } = await readLocation(props);
  const amount = new Intl.NumberFormat('en-US');
  const url = absoluteSiteUrl(`/${locale}${path}`);
  const schema = index && url ? {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: ar ? 'الرئيسية' : 'Home', item: absoluteSiteUrl(homePath(locale)) },
          { '@type': 'ListItem', position: 2, name: areaName, item: url },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: title, description, url,
        inLanguage: ar ? 'ar-EG' : 'en-EG',
      },
    ],
  } : null;

  return (
    <>
      {schema && <JsonLd data={schema} />}
      <main dir={ar ? 'rtl' : 'ltr'} className="cc-location-page">
        <header className="cc-location-header">
          <PageBrand locale={locale} />
          <h1>{title}</h1>
          <p className="cc-location-description">
            {ar ? `عدد المحلات ${stores.length} · عدد القطع ${products.length}` : `Stores ${stores.length} · Pieces ${products.length}`}
          </p>
        </header>

        {catalog?.source === 'demo' && (
          <p className="cc-demo-notice">{ar ? 'نسخة تجريبية.' : 'Demo version.'}</p>
        )}

        {!catalog ? (
          <p className="cc-data-message is-error" role="alert">
            {ar ? 'تعذّر تحميل المحلات. حاول تحديث الصفحة.' : 'Could not load stores. Please refresh the page.'}
          </p>
        ) : stores.length > 0 ? (
          <section className="cc-stores-grid" aria-labelledby="stores-heading">
            <h2 id="stores-heading">{ar ? 'المحلات' : 'Stores'}</h2>
            <ul>
              {stores.map(store => (
                <li key={store.id} className="cc-store-card">
                  <a href={`/${locale}/stores/${encodeURIComponent(store.slug)}`}>
                    <CatalogImage image={store.image} width={300} height={225} alt={ar ? store.ar : store.en} />
                    <h3>{ar ? store.ar : store.en}</h3>
                    <p className="cc-store-address">
                      {ar ? store.addressAr : store.addressEn}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="cc-empty-state">
            {ar ? 'لا توجد محلات في هذه المنطقة حالياً.' : 'No stores found in this area yet.'}
          </p>
        )}

        {products.length > 0 && (
          <section className="cc-products-grid" aria-labelledby="products-heading">
            <h2 id="products-heading">{ar ? 'منتجات مختارة' : 'Featured products'}</h2>
            <ul>
              {products.slice(0, 12).map(product => (
                <li key={product.id} className="cc-product-card">
                  <a href={`/${locale}/products/${encodeURIComponent(product.id)}`}>
                    <CatalogImage image={product.image} width={300} height={225} alt={ar ? product.ar : product.en} />
                    <h3>{ar ? product.ar : product.en}</h3>
                    <p className="cc-product-price">
                      {product.discountPercent ? (
                        <>
                          <del>{amount.format(product.price)} EGP</del>
                          <strong>{amount.format(salePrice(product.price, product.discountPercent))} EGP</strong>
                        </>
                      ) : (
                        `${amount.format(product.price)} EGP`
                      )}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
