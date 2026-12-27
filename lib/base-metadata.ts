import type { Metadata } from 'next';
import { SITE_ORIGIN } from '@/lib/site-seo';

// Permanent URL for the shirt mark. Keep the previous URL available for existing clients.
const siteIcon = '/cairo-clothes-hanger.png';

export function baseMetadata(): Metadata {
  return {
    metadataBase: SITE_ORIGIN ? new URL(SITE_ORIGIN) : undefined,
    title: {
      default: 'CAIRO CLOTHES — Fashion for Everyone',
      template: '%s | CAIRO CLOTHES',
    },
    description: 'Discover local fashion, compare pieces, and find your store.',
    applicationName: 'CAIRO CLOTHES',
    icons: { icon: { url: siteIcon, type: 'image/png', sizes: '384x384' }, apple: siteIcon },
    openGraph: {
      type: 'website',
      siteName: 'CAIRO CLOTHES',
      title: 'CAIRO CLOTHES — Fashion for Everyone',
      description: 'Discover local fashion, compare pieces, and find your store.',
    },
    twitter: {
      card: 'summary_large_image',
      site: '@CairoClothes',
      creator: '@CairoClothes',
    },
    robots: { index: true, follow: true },
  };
}
