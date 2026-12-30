import { notFound } from 'next/navigation';
import { getStoreAreas, getStoreCatalog } from '@/lib/catalog-server';
import { approvedShop, onlineMerchant } from '@/lib/online-merchant';
import { CatalogImage } from '@/components/CatalogImage';
import { StoreAddress } from '@/components/StoreAddress';
import { OnlineStoresOrder } from '@/components/OnlineStoresOrder';
import '@/components/online-stores.css';
import '@/components/store-directory-area.css';
import { OnlineStoresPreview } from '@/components/OnlineStoresPreview';

export const metadata = { robots: { index: false, follow: false } };

export default async function OnlineStoresPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ shop?: string; area?: string }>;
}) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const { shop, area } = await searchParams;
  if (shop !== undefined && typeof shop !== 'string') notFound();
  const orderPage = shop?.startsWith('order-');
  if (orderPage && (!onlineMerchant || shop !== 'order-' + onlineMerchant.slug)) notFound();
  const [areas, real] = await Promise.all([
    orderPage ? undefined : getStoreAreas(),
    onlineMerchant && (!shop || orderPage)
      ? getStoreCatalog(onlineMerchant.slug).then(data => approvedShop(onlineMerchant, data))
      : null,
  ]);
  if (orderPage) {
    if (!real) notFound();
    return <OnlineStoresOrder key={real.slug} locale={locale} shop={real} />;
  }
  const selected = areas?.find(item => item.id === area);
  const ar = locale === 'ar';
  return <OnlineStoresPreview locale={locale} shopId={shop} areas={areas ?? []} area={selected?.id}>
    {real && (!selected || selected.id === real.area.id) && <section>
      <h2>{ar ? 'طلبات عبر واتساب' : 'Request items on WhatsApp'}</h2>
      <div className="online-grid cc-store-tiles">
        <a className="online-card" href={'/' + locale + '/online-stores?shop=order-' + encodeURIComponent(real.slug)}>
          <CatalogImage image={real.items[0].image} width={420} height={525} alt="" priority />
          <div>
            <h2><bdi>{real[locale]}</bdi></h2>
            <StoreAddress locale={locale} store={real} area={real.area[locale]} />
            <b>{real.items.length} {ar ? 'قطعة' : real.items.length === 1 ? 'piece' : 'pieces'}</b>
          </div>
        </a>
      </div>
    </section>}
  </OnlineStoresPreview>;
}
