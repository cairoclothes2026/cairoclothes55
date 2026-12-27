import { PublicVitals } from '@/components/PublicVitals';
import { SignatureInks } from '@/components/BrandSignature';
import { notFound } from 'next/navigation';
import type { Metadata, Viewport } from 'next';
import '../globals.css';
import '../mobile-controls.css';
import '../catalog-pages.css';
import '@/components/onboarding.css';
import '../site-views.css';
import '../legal.css';
import '../interior-brand.css';
import '../storefront.css';
import { baseMetadata } from '@/lib/base-metadata';
import { PageNavigation } from '@/components/PageNavigation';
import { LegalSiteFooter } from '@/components/LegalSiteFooter';

const supportedLocales = ['ar', 'en'] as const;

export const viewport: Viewport = { themeColor: '#252422' };

export async function generateMetadata(): Promise<Metadata> {
  return { ...baseMetadata(), robots: { index: false, follow: true } };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!supportedLocales.includes(locale as (typeof supportedLocales)[number])) notFound();
  const language = locale === 'en' ? 'en-u-nu-latn' : 'ar-u-nu-latn';
  return (
    <html lang={language} dir={locale === 'en' ? 'ltr' : 'rtl'}>
      <head>
        <link rel="stylesheet" href="/cc-header-17.css?v=2" />
        <link rel="stylesheet" href="/cc-interface-17.css?v=7" />
        <link rel="stylesheet" href="/cc-strip-17.css?v=4" />
        <script type="module" async src="/cc-interface-17.mjs?v=7" />
        <link rel="preload" href="/fonts/Impact.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/Alyamama-Regular.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
      </head>
      <body>
        <SignatureInks /><PublicVitals />
        <PageNavigation locale={locale as 'ar' | 'en'} />{children}<LegalSiteFooter locale={locale as 'ar' | 'en'} />
      </body>
    </html>
  );
}
