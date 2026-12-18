import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { JsonLd } from '@/components/JsonLd';
import { StoreProfile } from '@/components/StoreProfile';
import { getStoreCatalog } from '@/lib/catalog-server';
import { homePath } from '@/lib/home-path';
import { absoluteSiteUrl, catalogMetadata, catalogPlace, catalogShareImage, shouldIndexPage } from '@/lib/site-seo';

type PageProps = { params: Promise<{ locale: string; slug: string }> };

async function storeView({ params }: PageProps) {
  const { locale, slug } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const catalog = await getStoreCatalog(slug);
  const store = catalog?.stores.find(item => item.slug === slug);
  if (catalog?.source === 'database' && !store) notFound();
  const area = catalog?.areas.find(item => item.id === store?.areaId);
  return {
    locale, slug, catalog, store, area,
    path: `/stores/${encodeURIComponent(slug)}`,
    image: catalogShareImage(store?.image),
    index: shouldIndexPage(catalog, Boolean(store)),
  } as const;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale, store, area, path, image, index } = await storeView(props);
  const ar = locale === 'ar';
  if (!store) {
    return { title: ar ? 'صفحة المحل' : 'Store profile', robots: { index: false, follow: true } };
  }

  const name = store[locale];
  const place = catalogPlace(locale, area);
  const title = ar ? `${name} في ${place}` : `${name} in ${place}`;
  const description = ar
    ? `تعرّف على عنوان ${name} في ${place}، وتصفّح الملابس والأسعار المنشورة. تواصل مع المحل لتأكيد المقاسات قبل الزيارة.`
    : `Find the address of ${name} in ${place}, browse listed pieces and prices, and contact the store to confirm sizes before you visit.`;
  return catalogMetadata({ locale, path, title, description, index, image: image ? { url: image, alt: name } : undefined });
}

export default async function StorePage(props: PageProps) {
  const { locale, slug, catalog, store, area, path, image, index } = await storeView(props);
  const ar = locale === 'ar';
  const url = absoluteSiteUrl(`/${locale}${path}`);
  const schema = index && store && url ? {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: ar ? 'الرئيسية' : 'Home', item: absoluteSiteUrl(homePath(locale)) },
          { '@type': 'ListItem', position: 2, name: ar ? 'دليل المحلات' : 'Store directory', item: absoluteSiteUrl(`/${locale}/stores`) },
          { '@type': 'ListItem', position: 3, name: store[locale], item: url },
        ],
      },
      {
        '@type': 'ClothingStore',
        '@id': `${url}#store`,
        name: store[locale],
        description: (ar ? store.descriptionAr : store.descriptionEn) || undefined,
        url,
        image: image ? [image] : undefined,
        telephone: store.phone,
        address: {
          '@type': 'PostalAddress',
          streetAddress: (ar ? store.addressAr : store.addressEn) || undefined,
          addressLocality: area?.[locale] || (ar ? 'القاهرة' : 'Cairo'),
          addressRegion: 'Cairo Governorate',
          addressCountry: 'EG',
        },
        geo: Number.isFinite(store.latitude) && Number.isFinite(store.longitude) ? {
          '@type': 'GeoCoordinates', latitude: store.latitude, longitude: store.longitude,
        } : undefined,
        hasMap: store.locationUrl,
        openingHoursSpecification: store.openingHoursSpecification,
      },
    ],
  } : null;

  return <>{schema && <JsonLd data={schema} />}<StoreProfile locale={locale} slug={slug} initialCatalog={catalog} /></>;
}
