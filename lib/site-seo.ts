import type { Metadata } from 'next';
import type { Area, CatalogData, Locale, Product } from '@/lib/catalog';
import { catalogImageUrl, IMAGE_FALLBACK } from '@/lib/catalog-image-url';
import { productImagePath } from '@/lib/product-image-path';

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

// Only Arabic URLs can open directly. Internal English pages must not advertise
// the redirecting /en URL as canonical or publish one-way hreflang links.
export function localizedAlternates(locale: Locale, route: string) {
  if (!SITE_ORIGIN || locale !== 'ar') return undefined;
  return {
    canonical: route,
    languages: { ar: route, 'x-default': route },
  };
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
// The public entry policy in proxy.ts still sends external English visits to Arabic.
export function catalogMetadata({
  locale, path, title, description, index, image,
}: {
  locale: Locale;
  path: `/${string}`;
  title: string;
  description: string;
  index: boolean;
  image?: { url: string; alt: string };
}): Metadata {
  const route = `/${locale}${path}`;
  return {
    title,
    description,
    alternates: localizedAlternates(locale, route),
    robots: { index: locale === 'ar' && index, follow: true },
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
