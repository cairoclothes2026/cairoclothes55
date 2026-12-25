import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { StoreDirectory } from '@/components/StoreDirectory';
import type { DirectoryCategory } from '@/lib/directory-inventory';
import type { Locale } from '@/lib/catalog';
import { readCategoryQuery } from '@/lib/category-filters';
import { pagedCatalog, STORE_PAGE_SIZE } from '@/lib/paged-catalog';
import { catalogMetadata, shouldIndexPage } from '@/lib/site-seo';
import { CatalogPager } from '../_catalog/CatalogPager';

type Query = { category?: string | string[]; page?: string | string[] };
type PageProps = { params: Promise<{ locale: string }>; searchParams: Promise<Query> };

function pathFor(category: DirectoryCategory, page: number): `/${string}` {
  const query = new URLSearchParams();
  if (category !== 'all') query.set('category', category);
  if (page > 1) query.set('page', String(page));
  return query.size ? `/stores?${query}` : '/stores';
}

const directoryView = cache(async (locale: Locale, category: DirectoryCategory, page: number) => {
  const catalog = await pagedCatalog({ kind: 'directory', category, storePage: page });
  const pages = Math.ceil((catalog?.totalStores ?? 0) / STORE_PAGE_SIZE);
  if (catalog && page > 1 && page > pages) redirect(`/${locale}${pathFor(category, 1)}`);
  return { locale, category, page, catalog, pages, ar: locale === 'ar' };
});

async function readDirectory({ params, searchParams }: PageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const category = query.category ?? 'all';
  const { page } = readCategoryQuery({ page: query.page });
  if (category !== 'all' && category !== 'men' && category !== 'women' && category !== 'kids') redirect(`/${locale}/stores`);
  if (!page || query.category === 'all') redirect(`/${locale}${pathFor(category, 1)}`);
  return directoryView(locale, category, page);
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale, category, page, catalog, ar } = await readDirectory(props);
  const title = ar ? 'دليل محلات الملابس في القاهرة' : 'Cairo Clothing Store Directory';
  return catalogMetadata({
    locale,
    path: pathFor('all', category === 'all' ? page : 1),
    index: category === 'all' && shouldIndexPage(catalog, Boolean(catalog?.stores.length)),
    title: page === 1 ? title : `${title} — ${ar ? 'صفحة' : 'Page'} ${page}`,
    description: ar
      ? 'تصفّح محلات الملابس في القاهرة، واعرف عنوان كل محل ومنطقته وتواصل معه قبل الزيارة.'
      : 'Explore clothing stores across Cairo, find their locations and contact them before you visit.',
  });
}

export default async function Stores(props: PageProps) {
  const { locale, category, page, catalog, pages, ar } = await readDirectory(props);
  return (
    <StoreDirectory locale={locale} catalog={catalog} category={category}>
      <CatalogPager locale={locale} page={page} pages={pages} label={ar ? 'صفحات المحلات' : 'Store pages'}
        href={next => `/${locale}${pathFor(category, next)}`} />
    </StoreDirectory>
  );
}
