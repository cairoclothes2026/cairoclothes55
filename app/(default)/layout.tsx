import { PublicVitals } from '@/components/PublicVitals';
import { StorefrontStyles } from '@/components/StorefrontStyles';
import { SignatureInks } from '@/components/BrandSignature';
import type { Viewport } from 'next';
import '../globals.css';
import '../mobile-controls.css';
import '../storefront.css';
import { baseMetadata } from '@/lib/base-metadata';

export const viewport: Viewport = { themeColor: '#252422' };
export const metadata = baseMetadata();

export default function DefaultRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar-u-nu-latn" dir="rtl">
      <head>
        <StorefrontStyles />
        <script type="module" async src="/cc-interface-17.mjs?v=6.1" />
        <link rel="preload" href="/fonts/Impact.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/Alyamama-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body><SignatureInks /><PublicVitals />{children}</body>
    </html>
  );
}
