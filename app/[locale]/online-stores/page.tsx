import { notFound } from 'next/navigation';
import { getStoreAreas } from '@/lib/catalog-server';
import { OnlineStoresPreview } from '@/components/OnlineStoresPreview';

export const metadata = { robots: { index: false, follow: false } };

export default async function OnlineStoresPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ shop?: string; area?: string }>;
}) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const [{ shop, area }, areas] = await Promise.all([searchParams, getStoreAreas()]);
  const selected = areas?.find(item => item.id === area);
  return <OnlineStoresPreview locale={locale} shopId={shop} areas={areas ?? []} area={selected?.id} />;
}
