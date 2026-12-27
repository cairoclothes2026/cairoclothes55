'use client';

import { usePathname } from 'next/navigation';
import { SignatureInks } from '@/components/BrandSignature';
import { PageNavigation } from '@/components/PageNavigation';
import { StorefrontFooter } from '@/components/StorefrontFooter';
import { homePath } from '@/lib/home-path';
import './globals.css';
import './legal.css';
import './storefront.css';

export default function MissingPage() {
  const en = /^\/en(?:\/|$)/.test(usePathname() || '/');
  const locale = en ? 'en' : 'ar';
  const title = en ? 'Page not found' : 'الصفحة غير موجودة';
  return (
    <html lang={locale} dir={en ? 'ltr' : 'rtl'}>
      <head>
        <title>{title + ' | CAIRO CLOTHES'}</title>
        <meta name="robots" content="noindex" />
        <meta name="theme-color" content="#252422" />
        <link rel="icon" href="/cairo-clothes-hanger.png" type="image/png" sizes="384x384" />
      </head>
      <body>
        <SignatureInks />
        <PageNavigation locale={locale} />
        <main className="cc-about cc-missing">
          <h1>{title}</h1>
          <p>{en ? 'Search for clothing or browse stores from the homepage.' : 'يمكنك البحث عن قطعة ملابس أو تصفّح المحلات من الصفحة الرئيسية.'}</p>
          <a href={homePath(locale)}>{en ? 'Back to home' : 'العودة للرئيسية'}</a>
        </main>
        <StorefrontFooter locale={locale} />
      </body>
    </html>
  );
}
