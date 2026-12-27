'use client';

import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { LEGAL_DOCUMENTS, legalUrl, type LegalDocumentId } from '@/lib/legal';
import { homePath } from '@/lib/home-path';
import { t, type Locale } from '@/lib/catalog';

function ShopLanguageLink({ href, children }: { href: string; children: React.ReactNode }) {
  const shop = useSearchParams().get('shop');
  return <a href={shop ? href + '?shop=' + encodeURIComponent(shop) : href} lang={href.slice(1, 3)} className="cc-site-lang">{children}</a>;
}

export function LanguageLink({ locale, short = false }: { locale: Locale; short?: boolean }) {
  const path = usePathname() || '/';
  const other = locale === 'ar' ? 'en' : 'ar';
  const suffix = path.replace(/^\/(ar|en)(?=\/|$)/, '').replace(/\/+$/, '');
  const href = suffix ? '/' + other + suffix : homePath(other);
  const label = t(locale, 'English', 'العربية');
  const text = short ? t(locale, 'EN', 'عربي') : label;
  const link = <a href={href} className="cc-site-lang" lang={other} hrefLang={other} aria-label={label}>{text}</a>;
  if (suffix !== '/online-stores') return link;
  return <Suspense fallback={link}><ShopLanguageLink href={href}>{text}</ShopLanguageLink></Suspense>;
}

const documentIds: LegalDocumentId[] = ['terms', 'privacy', 'merchant-agreement', 'product-policy'];

export function StorefrontFooter({ locale, homeFooter = false, isDemo = false }: {
  locale: Locale; homeFooter?: boolean; isDemo?: boolean;
}) {
  const tr = (ar: string, en: string) => t(locale, ar, en);
  const base = '/' + locale;
  const home = homePath(locale);
  const groups = [
    { title: tr('اكتشف', 'Explore'), links: [
      [home + '#discover', tr('اكتشف المنتجات', 'Discover products')],
      [base + '/stores', tr('دليل المحلات', 'Store directory')],
      [base + '/online-stores', tr('متاجر أونلاين', 'Online stores')],
      [base + '/favorites', tr('المفضلة', 'Favorites')],
      [base + '/about', tr('عن كايرو كلوثز', 'About us')],
    ] },
    { title: tr('الحساب والمحلات', 'Accounts & stores'), links: [
      [base + '/login', tr('تسجيل الدخول', 'Sign in')],
      [base + '/register', tr('إنشاء حساب', 'Create account')],
      [base + '/account', tr('حسابي', 'My account')],
      [base + '/join-store', tr('أضف محلك', 'List your store')],
      [base + '/store-dashboard', tr('إدارة المحل', 'Store dashboard')],
      [base + '/delete-account', tr('كيفية حذف الحساب', 'How to delete your account')],
    ] },
    { title: tr('السياسات والاتفاقيات', 'Policies & agreements'), links: [
      ...documentIds.map(id => [legalUrl(locale, id), LEGAL_DOCUMENTS[id].title[locale]]),
    ] },
  ];
  return (
    <footer className={homeFooter ? 'cc-footer' : 'cc-legal-site-footer'} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <div className="cc-site-foot">
        <div className="cc-foot-head">
          <a href={home} className="cc-wordmark" dir="ltr">CAIRO CLOTHES</a>
          <span>{tr('اكتشف محليًا، اختر بثقة.', 'Discover local. Choose well.')}</span>
        </div>
        <div className="cc-foot-cols">
          {groups.map(({ title, links }) => <nav key={title} aria-label={title}>
            <h2>{title}</h2>
            {links.map(([href, name]) => <a key={href} href={href}>{name}</a>)}
          </nav>)}
        </div>
        <div className="cc-foot-meta">
          <a href="mailto:cairoclothes2026@gmail.com" dir="ltr">cairoclothes2026@gmail.com</a>
          <LanguageLink locale={locale} />
        </div>
        {homeFooter && <p className="cc-foot-note">{isDemo ? tr('نسخة تجريبية.', 'Demo version.') : tr(
          'تُحدّث المحلات المشاركة بيانات منتجاتها وأسعارها وتوفرها. تواصل مع المحل لتأكيد التفاصيل قبل الزيارة.',
          'Participating stores update their product, price and availability details. Contact the store to confirm before visiting.'
        )}</p>}
        <p className="cc-foot-copy">© 2026 <bdi>CAIRO CLOTHES</bdi> · {tr('جميع الحقوق محفوظة', 'All rights reserved')}</p>
      </div>
    </footer>
  );
}
