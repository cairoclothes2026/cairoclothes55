'use client';

import { usePathname } from 'next/navigation';
import { StorefrontFooter } from './StorefrontFooter';
import type { Locale } from '@/lib/catalog';

export function LegalSiteFooter({ locale }: { locale: Locale }) {
  const path = usePathname()?.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/ar' || path === '/en' || path === '/' + locale + '/about') return null;
  return <StorefrontFooter locale={locale} />;
}
