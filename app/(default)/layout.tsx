import { PublicVitals } from '@/components/PublicVitals';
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
        <link rel="stylesheet" href="/cc-header-17.css?v=2" />
        <link rel="stylesheet" href="/cc-interface-17.css?v=6" />
        <link rel="stylesheet" href="/cc-strip-17.css?v=4" />
        <script type="module" async src="/cc-interface-17.mjs?v=6" />
        <link rel="preload" href="/fonts/Impact.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/Alyamama-Regular.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
      </head>
      <body><SignatureInks /><PublicVitals />{children}</body>
    </html>
  );
}
