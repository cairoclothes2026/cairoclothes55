'use client';

import { usePathname } from 'next/navigation';
import { Home, Search, Heart, Store, ShoppingBag, Menu } from 'lucide-react';
import { LanguageLink } from './StorefrontFooter';
import { AnimatedWordmark } from './AnimatedWordmark';
import { homePath } from '@/lib/home-path';
import type { Locale } from '@/lib/catalog';

// Wait for React to match the server markup before enhancing the header menu.
function markDockReady(node: HTMLElement | null) {
  node?.setAttribute('data-cc-dock-ready', '');
}

export function PageNavigation({ locale }: { locale: Locale }) {
  const path = usePathname();
  const home = homePath(locale);
  if (path === '/' || path === '/en' || path === '/en/') return null;
  const ar = locale === 'ar';
  const prefix = '/' + locale;
  const inside = /^\/(ar|en)\/(account|favorites|store-dashboard|admin|merchant|subscriptions)(\/|$)/.test(path);
  const links = [
    { href: home, name: ar ? 'الرئيسية' : 'Home', Icon: Home },
    { href: home + '#discover', name: ar ? 'البحث' : 'Search', Icon: Search },
    { href: prefix + '/favorites', name: ar ? 'المفضلة' : 'Favorites', Icon: Heart },
    { href: prefix + '/stores', name: ar ? 'المحلات' : 'Stores', Icon: Store },
    { href: prefix + '/online-stores', name: ar ? 'أونلاين' : 'Online', Icon: ShoppingBag },
  ];
  return <>
    <div className="persistent-brand"><a href={home} aria-label="Cairo Clothes"><AnimatedWordmark /></a>
      <nav className="cc-site-tools" aria-label={ar ? 'التنقل الرئيسي' : 'Main navigation'}>
        {(path === prefix + '/stores' || path === prefix + '/online-stores') && <div id="cc-store-area-slot" className="cc-store-area-slot" />}
        <a href={prefix + '/stores'} className="cc-site-places">{ar ? 'المحلات' : 'Stores'}</a>
        {!inside && <a href={prefix + '/login'} className="cc-site-login">{ar ? 'تسجيل الدخول' : 'Sign in'}</a>}
        {inside
          ? <a href={prefix + '/account'} className="cc-site-action">{ar ? 'حسابي' : 'My account'}</a>
          : <a href={prefix + '/register'} className="cc-site-action">{ar ? 'إنشاء حساب' : 'Create account'}</a>}
        <LanguageLink locale={locale} short />
        <button type="button" className="ccu-trigger" popoverTarget="page-more" aria-label={ar ? 'القائمة' : 'Menu'}>
          <Menu size={23} strokeWidth={1.7} aria-hidden="true" />
        </button>
      </nav>
    </div>
    <nav ref={markDockReady} className="persistent-dock" aria-label={ar ? 'أقسام الموقع' : 'Site navigation'}>
      {links.map(({ href, name, Icon }) => <a href={href} key={href} aria-current={path === href ? 'page' : undefined}><Icon size={20} aria-hidden="true" />{name}</a>)}
      <button type="button" popoverTarget="page-more"><Menu size={20} aria-hidden="true" />{ar ? 'المزيد' : 'More'}</button>
      <div id="page-more" popover="auto">
        <a href={prefix + '/account'}>{ar ? 'حسابي' : 'My account'}</a>
        <a href={prefix + '/account#wardrobe'}>{ar ? 'دولابي' : 'My wardrobe'}</a>
        <a href={prefix + '/subscriptions'}>{ar ? 'الاشتراكات' : 'Subscriptions'}</a>
        <a href={prefix + '/join-store'}>{ar ? 'لأصحاب المحلات' : 'For store owners'}</a>
        <a href={homePath(ar ? 'en' : 'ar')}>{ar ? 'English' : 'العربية'}</a>
      </div>
    </nav>
  </>;
}
