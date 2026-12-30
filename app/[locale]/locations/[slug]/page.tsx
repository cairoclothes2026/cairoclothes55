import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import type { Locale } from '@/lib/catalog';
import { pagedCatalog, LOCATION_PAGE_SIZE, STORE_PAGE_SIZE } from '@/lib/paged-catalog';
import { readCategoryQuery } from '@/lib/category-filters';
import { CatalogPager } from '../../_catalog/CatalogPager';
import { salePrice } from '@/lib/number-format';
import { homePath } from '@/lib/home-path';
import { absoluteSiteUrl, catalogMetadata, shouldIndexPage } from '@/lib/site-seo';
import { JsonLd } from '@/components/JsonLd';
import { ProductLink } from '@/components/ProductLink';
import { PageBrand } from '@/components/PageBrand';
import { CatalogImage } from '@/components/CatalogImage';
import { CatalogRetry } from '@/components/CatalogRetry';

type Query = { page?: string | string[]; stores?: string | string[] };
type PageProps = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Query> };

function pathFor(slug: string, page: number, storePage: number): `/${string}` {
  const query = new URLSearchParams();
  if (page > 1) query.set('page', String(page));
  if (storePage > 1) query.set('stores', String(storePage));
  return `/locations/${encodeURIComponent(slug)}${query.size ? '?' + query : ''}`;
}

const locationView = cache(async (locale: Locale, slug: string, page: number, storePage: number) => {
  const catalog = await pagedCatalog({ kind: 'location', area: slug, page, storePage });
  const area = catalog?.areas.find(item => item.id === slug);
  if (catalog && !area) notFound();
  const stores = catalog?.stores ?? [];
  const products = catalog?.products ?? [];
  const storePages = Math.ceil((catalog?.totalStores ?? 0) / STORE_PAGE_SIZE);
  const pages = Math.ceil((catalog?.totalProducts ?? 0) / LOCATION_PAGE_SIZE);
  if (catalog && (page > Math.max(1, pages) || storePage > Math.max(1, storePages))) {
    redirect(`/${locale}${pathFor(slug, page > pages ? 1 : page, storePage > storePages ? 1 : storePage)}`);
  }
  const ar = locale === 'ar';
  const areaName = area?.[locale] ?? (ar ? 'القاهرة' : 'Cairo');
  const title = ar ? `ملابس في ${areaName}` : `Clothing in ${areaName}`;
  const description = ar
    ? `اكتشف محلات الملابس في ${areaName}، وقارن أسعار القطع المنشورة وتعرّف على عناوين المحلات قبل زيارتها.`
    : `Find clothing stores in ${areaName}, compare listed prices and check the store locations before visiting.`;
  return {
    locale, ar, catalog, stores, products, areaName, title, description,
    path: pathFor(slug, page, storePage), slug, page, pages, storePage, storePages,
    index: page === 1 && storePage === 1 && shouldIndexPage(catalog, stores.length > 0 || products.length > 0),
  } as const;
});

async function readLocation({ params, searchParams }: PageProps) {
  const [{ locale, slug }, query] = await Promise.all([params, searchParams]);
  if (!slug || slug.length > 100) notFound();
  const page = readCategoryQuery({ page: query.page }).page;
  const storePage = readCategoryQuery({ page: query.stores }).page;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  if (page && page > 1 && storePage && storePage > 1) redirect(`/${locale}${pathFor(slug, page, 1)}`);
  if (!page || !storePage) redirect(`/${locale}${pathFor(slug, page || 1, storePage || 1)}`);
  return locationView(locale, slug, page, storePage);
}

export async function generateMetadata(props: PageProps) {
  return catalogMetadata(await readLocation(props));
}

export default async function LocationPage(props: PageProps) {
  const { locale, ar, catalog, stores, products, areaName, title, description, path, index, slug, page, pages, storePage, storePages } = await readLocation(props);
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
          {catalog && <p className="cc-location-description">
            {ar ? `عدد المحلات ${catalog.totalStores} · عدد القطع ${catalog.totalProducts}` : `Stores ${catalog.totalStores} · Pieces ${catalog.totalProducts}`}
          </p>}
        </header>

        {catalog?.source === 'demo' && (
          <p className="cc-demo-notice">{ar ? 'نسخة تجريبية.' : 'Demo version.'}</p>
        )}

        {!catalog ? (
          <CatalogRetry ar={ar} resource="stores" />
        ) : stores.length > 0 ? (
          <section className="cc-stores-grid" aria-labelledby="stores-heading">
            <h2 id="stores-heading">{ar ? 'المحلات' : 'Stores'}</h2>
            <ul>
              {stores.map((store, position) => (
                <li key={store.id} className="cc-store-card">
                  <a href={`/${locale}/stores/${encodeURIComponent(store.slug)}`}>
                    <CatalogImage image={store.image} width={300} height={225} alt={ar ? store.ar : store.en}
                      priority={position === 0} nearViewport={position >= 6} />
                    <h3>{ar ? store.ar : store.en}</h3>
                    <p className="cc-store-address">
                      {ar ? store.addressAr : store.addressEn}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
            <CatalogPager locale={locale} page={storePage} pages={storePages} label={ar ? 'صفحات المحلات' : 'Store pages'}
              href={next => `/${locale}${pathFor(slug, 1, next)}#stores-heading`} />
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
              {products.map((product, position) => (
                <li key={product.id} className="cc-product-card">
                  <ProductLink href={`/${locale}/products/${encodeURIComponent(product.id)}`}>
                    <CatalogImage image={product.image} width={300} height={225} alt={ar ? product.ar : product.en}
                      priority={stores.length === 0 && position === 0} nearViewport={stores.length + position >= 6} />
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
                  </ProductLink>
                </li>
              ))}
            </ul>
            <CatalogPager locale={locale} page={page} pages={pages} label={ar ? 'صفحات المنتجات' : 'Product pages'}
              href={next => `/${locale}${pathFor(slug, next, 1)}#products-heading`} />
          </section>
        )}
      </main>
    </>
  );
}
