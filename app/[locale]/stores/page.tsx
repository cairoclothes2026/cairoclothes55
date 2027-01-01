import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { StoreDirectory } from '@/components/StoreDirectory';
import { JsonLd } from '@/components/JsonLd';
import type { DirectoryCategory } from '@/lib/directory-inventory';
import type { Locale } from '@/lib/catalog';
import { readCategoryQuery } from '@/lib/category-filters';
import { pagedCatalog, STORE_PAGE_SIZE } from '@/lib/paged-catalog';
import { getStoreAreas } from '@/lib/catalog-server';
import { catalogCollection, catalogMetadata, shouldIndexPage } from '@/lib/site-seo';
import { CatalogPager } from '../_catalog/CatalogPager';

type Query = { category?: string | string[]; area?: string | string[]; page?: string | string[] };
type PageProps = { params: Promise<{ locale: string }>; searchParams: Promise<Query> };

function pathFor(category: DirectoryCategory, page: number, area?: string): `/${string}` {
  const query = new URLSearchParams();
  if (category !== 'all') query.set('category', category);
  if (area) query.set('area', area);
  if (page > 1) query.set('page', String(page));
  return query.size ? `/stores?${query}` : '/stores';
}

const directoryView = cache(async (locale: Locale, category: DirectoryCategory, page: number, area?: string) => {
  const [results, areas] = await Promise.all([
    pagedCatalog({ kind: 'directory', category, area, storePage: page }),
    getStoreAreas(),
  ]);
  const catalog = results && areas ? { ...results, areas } : results;
  const stale = !!(area && areas && !areas.some(item => item.id === area));
  const pages = stale ? 0 : Math.ceil((catalog?.totalStores ?? 0) / STORE_PAGE_SIZE);
  if (catalog && page > 1 && page > pages) redirect(`/${locale}${pathFor(category, 1, area)}`);
  const ar = locale === 'ar';
  const filtered = category !== 'all' || !!area;
  const label = ar ? 'دليل محلات الملابس في القاهرة' : 'Cairo Clothing Store Directory';
  return {
    locale, category, page, area, stale, catalog, pages, ar, label,
    path: pathFor('all', filtered ? 1 : page),
    index: !filtered && shouldIndexPage(catalog, Boolean(catalog?.stores.length)),
    title: page === 1 ? label : `${label} — ${ar ? 'صفحة' : 'Page'} ${page}`,
    description: ar
      ? 'تصفّح محلات الملابس في القاهرة، واعرف عنوان كل محل ومنطقته وتواصل معه قبل الزيارة.'
      : 'Explore clothing stores across Cairo, find their locations and contact them before you visit.',
  };
});

async function readDirectory({ params, searchParams }: PageProps) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const category = query.category ?? 'all';
  const { page, filters: { area }, error } = readCategoryQuery({ page: query.page, area: query.area });
  if (category !== 'all' && category !== 'men' && category !== 'women' && category !== 'kids') redirect(`/${locale}/stores`);
  if (!page || error || query.category === 'all' || (query.area !== undefined && !area)) redirect(`/${locale}${pathFor(category, 1, area)}`);
  return directoryView(locale, category, page, area);
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  return catalogMetadata(await readDirectory(props));
}

export default async function Stores(props: PageProps) {
  const view = await readDirectory(props);
  const { locale, category, page, area, stale, catalog, pages, ar } = view;
  const schema = catalogCollection(view, view.label, { stores: catalog?.stores });
  return (
    <StoreDirectory locale={locale} catalog={catalog} category={category} area={area} stale={stale}>
      {schema && <JsonLd data={schema} />}
      <CatalogPager locale={locale} page={page} pages={pages} label={ar ? 'صفحات المحلات' : 'Store pages'}
        href={next => `/${locale}${pathFor(category, next, area)}`} />
    </StoreDirectory>
  );
}
