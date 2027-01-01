import { initialGrid } from '@/lib/initial-grid';
import type { Metadata } from 'next';
import { connection } from 'next/server';
// Global storefront styles belong to server routes so the RSC and client
// bundles do not both emit the same hashed stylesheet.
import '@/components/home/home.css';
import { Discovery } from '@/components/Discovery';
import { JsonLd } from '@/components/JsonLd';
import type { CatalogData, Locale } from '@/lib/catalog';
import { getPublicCatalog } from '@/lib/catalog-server';
import { campaignStore } from '@/lib/campaign-provider';
import { homePath } from '@/lib/home-path';
import { storeIdentity } from '@/lib/structured-catalog';
import { absoluteSiteUrl, canIndexHome, localizedAlternates, SITE_ORIGIN } from '@/lib/site-seo';

const brand = 'CAIRO CLOTHES';
const arabicBrandNames = ['كايرو كلوثز', 'كايرو كلوثس'];
const homeCopy = {
  ar: {
    title: 'CAIRO CLOTHES | دليل محلات الملابس في القاهرة',
    description: 'كايرو كلوثز دليل لاكتشاف محلات الملابس في القاهرة. تصفّح المنتجات، قارن الأسعار والمقاسات، واعرف عنوان المحل قبل زيارته.',
    language: 'ar-EG',
    ogLocale: 'ar_EG',
  },
  en: {
    title: 'CAIRO CLOTHES | Clothing Stores and Local Fashion in Cairo',
    description: 'CAIRO CLOTHES is a guide to clothing stores in Cairo. Browse products from participating shops, compare prices and sizes, and find the store before you visit.',
    language: 'en-EG',
    ogLocale: 'en_EG',
  },
} as const;

export function homeMetadata(locale: Locale): Metadata {
  const copy = homeCopy[locale];
  const route = homePath(locale);
  const index = canIndexHome();
  return {
    title: { absolute: copy.title },
    description: copy.description,
    openGraph: {
      type: 'website',
      siteName: brand,
      locale: copy.ogLocale,
      title: copy.title,
      description: copy.description,
      url: absoluteSiteUrl(route),
    },
    alternates: localizedAlternates(locale, route, index),
    robots: { index, follow: true },
  };
}

function homeSchema(locale: Locale, catalog: CatalogData | null) {
  const siteUrl = absoluteSiteUrl('/');
  const pageUrl = absoluteSiteUrl(homePath(locale));
  if (!canIndexHome() || !siteUrl || !pageUrl) return null;

  const siteId = siteUrl + '#website';
  const orgId = SITE_ORIGIN + '#organization';
  const copy = homeCopy[locale];
  const featuredStores = catalog?.source === 'database' ? catalog.stores.slice(0, 6) : [];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': orgId,
        name: brand,
        alternateName: arabicBrandNames,
        url: siteUrl,
        logo: absoluteSiteUrl('/cairo-clothes-hanger.png'),
      },
      {
        '@type': 'WebSite',
        '@id': siteId,
        name: brand,
        alternateName: [...arabicBrandNames, 'cairoclothes.com'],
        url: siteUrl,
        inLanguage: ['ar-EG', 'en-EG'],
        publisher: { '@id': orgId },
      },
      {
        '@type': 'WebPage',
        '@id': pageUrl + '#webpage',
        url: pageUrl,
        name: copy.title,
        description: copy.description,
        inLanguage: copy.language,
        isPartOf: { '@id': siteId },
      },
      ...(featuredStores.length ? [{
        '@type': 'ItemList',
        name: locale === 'ar' ? 'محلات مرتبطة باختياراتك' : 'Stores behind your results',
        itemListElement: featuredStores.map((store, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          item: storeIdentity(
            store, catalog?.areas.find(area => area.id === store.areaId), locale,
            new URL(`/${locale}/stores/${encodeURIComponent(store.slug)}`, siteUrl).href,
          ),
        })),
      }] : []),
    ],
  };
}

export async function HomePage({ locale }: { locale: Locale }) {
  await connection();
  const [catalog, campaign] = await Promise.all([
    getPublicCatalog(undefined, 'discovery'),
    campaignStore.visible(),
  ]);
  const schema = homeSchema(locale, catalog);

  return (
    <>
      {schema && <JsonLd data={schema} />}
      <Discovery locale={locale} initialCatalog={initialGrid(catalog)} campaign={campaign} />
      <script type="module" async src="/cc-hero-25.mjs?v=2" />
    </>
  );
}
