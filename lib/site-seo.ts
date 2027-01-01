import type { Metadata } from 'next';
import type { Area, CatalogData, Locale, Product, Store } from '@/lib/catalog';
import { catalogImageUrl, IMAGE_FALLBACK } from '@/lib/catalog-image-url';
import { productImagePath } from '@/lib/product-image-path';
import { homePath } from '@/lib/home-path';

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

function readSiteOrigin() {
  if (!configuredSiteUrl) return undefined;
  try {
    const url = new URL(configuredSiteUrl);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export const SITE_ORIGIN = readSiteOrigin();

export function absoluteSiteUrl(path: string) {
  return SITE_ORIGIN ? new URL(path.replace(/^\//, ''), `${SITE_ORIGIN}/`).toString() : undefined;
}

export function canIndexHome() {
  return Boolean(process.env.NODE_ENV === 'production'
    && SITE_ORIGIN === 'https://cairoclothes.com');
}

export function canIndexSite() {
  const hasPublicDatabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  return canIndexHome() && hasPublicDatabase;
}

// The home page is the sole exception to the /<locale>/<path> convention.
// Use the same pair in HTML and XML, including encoded slugs and pagination.
export function languageRoutes(path: string) {
  const ar = path ? '/ar' + path : homePath('ar');
  const en = path ? '/en' + path : homePath('en');
  return { ar, en, 'x-default': ar };
}

export function localizedAlternates(locale: Locale, route: string, index = false) {
  if (!SITE_ORIGIN) return undefined;
  const home = route === homePath(locale);
  if (!home && !route.startsWith(`/${locale}/`)) return undefined;
  // Private and filtered pages must not join a public language cluster.
  if (!index) return { canonical: route };
  return { canonical: route, languages: languageRoutes(home ? '' : route.slice(3)) };
}

export function safeJsonLd(value: unknown) {
  return (JSON.stringify(value) ?? 'null').replace(/</g, '\\u003c');
}

/**
 * Whether a page should be indexable. A page is only indexable when the production
 * origin is valid, the public catalog was successfully loaded from the database,
 * and the page has useful published content. Otherwise it should be noindex,follow.
 */
export function shouldIndexPage(catalog: CatalogData | null | undefined, hasContent: boolean): boolean {
  return canIndexSite() && catalog?.source === 'database' && hasContent;
}

export const categoryLabels = {
  men: { ar: 'ملابس رجالية', en: "Men's clothing" },
  women: { ar: 'ملابس نسائية', en: "Women's clothing" },
  kids: { ar: 'ملابس أطفال', en: "Kids' clothing" },
} as const;

// Catalog pages use the same path for canonical, sharing, and language tags.
type CatalogPage = {
  locale: Locale;
  path: `/${string}`;
  title: string;
  description: string;
  index: boolean;
  image?: { url: string; alt: string };
};

export function catalogMetadata({
  locale, path, title, description, index, image,
}: CatalogPage): Metadata {
  const route = `/${locale}${path}`;
  return {
    title,
    description,
    alternates: localizedAlternates(locale, route, index),
    robots: { index, follow: true },
    openGraph: {
      type: 'website',
      siteName: 'CAIRO CLOTHES',
      title,
      description,
      locale: locale === 'ar' ? 'ar_EG' : 'en_EG',
      url: absoluteSiteUrl(route),
      ...(image ? { images: [image] } : {}),
    },
  };
}

// Match the rows rendered on this page, never a catalog-wide count or a hidden filter result.
export function catalogCollection(
  { locale, path, title, description, index }: CatalogPage,
  label: string,
  { stores = [], products = [] }: { stores?: Store[]; products?: Product[] },
) {
  const url = absoluteSiteUrl(`/${locale}${path}`);
  if (!index || !url || (!stores.length && !products.length)) return null;
  const entries = [
    ...stores.map(store => ({ name: store[locale], path: 'stores/' + encodeURIComponent(store.slug) })),
    ...products.map(product => ({ name: product[locale], path: 'products/' + encodeURIComponent(product.id) })),
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: locale === 'ar' ? 'الرئيسية' : 'Home', item: absoluteSiteUrl(homePath(locale)) },
          { '@type': 'ListItem', position: 2, name: label, item: url },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: title, description, url,
        inLanguage: locale === 'ar' ? 'ar-EG' : 'en-EG',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: entries.map((entry, i) => ({
            '@type': 'ListItem', position: i + 1, name: entry.name,
            url: absoluteSiteUrl(`/${locale}/${entry.path}`),
          })),
        },
      },
    ],
  };
}

export function catalogPlace(locale: Locale, area?: Area) {
  const city = locale === 'ar' ? 'القاهرة' : 'Cairo';
  const district = area?.[locale]?.trim();
  return district && district !== city
    ? [district, city].join(locale === 'ar' ? '، ' : ', ')
    : city;
}

export function catalogShareImage(source?: string) {
  if (!source) return undefined;
  const image = catalogImageUrl(source, 1200);
  if (image === IMAGE_FALLBACK || image === '/images/store-placeholder.svg') return undefined;
  return image.startsWith('/') ? absoluteSiteUrl(image) : image;
}

export function productShareImage(product: Pick<Product, 'id' | 'image'>) {
  const path = productImagePath(product.id, product.image);
  return path ? absoluteSiteUrl(path) : catalogShareImage(product.image);
}
