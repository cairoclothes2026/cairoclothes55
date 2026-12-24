import { initialGrid } from '@/lib/initial-grid';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { StoreDirectory } from '@/components/StoreDirectory';
import { getPublicCatalog } from '@/lib/catalog-server';
import { directoryInventory } from '@/lib/directory-inventory';
import { catalogMetadata, shouldIndexPage } from '@/lib/site-seo';

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const catalog = await getPublicCatalog();
  const ar = locale === 'ar';

  return catalogMetadata({
    locale,
    path: '/stores',
    index: shouldIndexPage(catalog, Boolean(catalog?.stores.length)),
    title: ar ? 'دليل محلات الملابس في القاهرة' : 'Cairo Clothing Store Directory',
    description: ar
      ? 'تصفّح محلات الملابس في القاهرة، واعرف عنوان كل محل ومنطقته وتواصل معه قبل الزيارة.'
      : 'Explore clothing stores across Cairo, find their locations and contact them before you visit.',
  });
}

export default async function Stores({ params }: PageProps) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const catalog = initialGrid(await getPublicCatalog());
  return <StoreDirectory
    locale={locale}
    initialCatalog={catalog ? { ...catalog, products: [] } : null}
    inventory={catalog ? directoryInventory(catalog.products) : undefined}
  />;
}
