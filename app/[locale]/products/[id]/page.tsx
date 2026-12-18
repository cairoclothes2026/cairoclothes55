import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { JsonLd } from '@/components/JsonLd';
import { ProductProfile } from '@/components/ProductProfile';
import { getPublicCatalog } from '@/lib/catalog-server';
import { homePath } from '@/lib/home-path';
import { salePrice } from '@/lib/number-format';
import { absoluteSiteUrl, catalogMetadata, catalogPlace, catalogShareImage, categoryLabels, shouldIndexPage } from '@/lib/site-seo';

type PageProps = { params: Promise<{ locale: string; id: string }> };

async function productView({ params }: PageProps) {
  const { locale, id } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  const catalog = await getPublicCatalog(id);
  const product = catalog?.products.find(item => item.id === id);
  const store = product && catalog?.stores.find(item => item.id === product.storeId);
  if (catalog?.source === 'database' && (!product || !store)) notFound();
  const area = catalog?.areas.find(item => item.id === store?.areaId);
  return {
    locale, id, catalog, product, store, area,
    path: `/products/${encodeURIComponent(id)}`,
    image: catalogShareImage(product?.image),
    index: shouldIndexPage(catalog, Boolean(product && store)),
  } as const;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale, product, store, area, path, index, image } = await productView(props);
  const ar = locale === 'ar';
  if (!product || !store) {
    return { title: ar ? 'تفاصيل المنتج' : 'Product details', robots: { index: false, follow: true } };
  }
  const name = product[locale];
  const place = catalogPlace(locale, area);
  const price = salePrice(product.price, product.discountPercent);
  const title = ar ? `${name} لدى ${store.ar} في ${place}` : `${name} at ${store.en} in ${place}`;
  const description = product.available
    ? ar
      ? `سعر ${name} لدى ${store.ar} في ${place} هو ${price} جنيهًا. تأكّد من المقاس والتوفّر مع المحل قبل الزيارة.`
      : `Find ${name} at ${store.en} in ${place} for EGP ${price}. Confirm the size and availability before visiting.`
    : ar
      ? `${name} غير متاح حاليًا لدى ${store.ar} في ${place}. تواصل مع المحل للاستفسار عن موعد توفّره.`
      : `${name} is currently unavailable at ${store.en} in ${place}. Ask the store when it will be back.`;

  return catalogMetadata({ locale, path, title, description, index, image: image ? { url: image, alt: name } : undefined });
}

export default async function ProductPage(props: PageProps) {
  const { locale, id, catalog, product, store, area, path, index, image } = await productView(props);
  const ar = locale === 'ar';
  const productUrl = absoluteSiteUrl(`/${locale}${path}`);
  const storeUrl = store && absoluteSiteUrl(`/${locale}/stores/${encodeURIComponent(store.slug)}`);
  const schema = index && product && store && productUrl && storeUrl ? {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: ar ? 'الرئيسية' : 'Home', item: absoluteSiteUrl(homePath(locale)) },
          { '@type': 'ListItem', position: 2, name: categoryLabels[product.category][locale], item: absoluteSiteUrl(`/${locale}/${product.category}`) },
          { '@type': 'ListItem', position: 3, name: product[locale], item: productUrl },
        ],
      },
      {
        '@type': 'Product',
        '@id': `${productUrl}#product`,
        name: product[locale],
        sku: product.id,
        url: productUrl,
        description: (ar ? product.descriptionAr : product.descriptionEn) || undefined,
        image: image ? [image] : undefined,
        category: categoryLabels[product.category][locale],
        // Only published attributes are product facts. The card swatch is a UI fallback.
        color: product.colors?.length ? product.colors : undefined,
        material: product.fabric || undefined,
        size: product.sizes.length ? product.sizes : undefined,
        offers: {
          '@type': 'Offer',
          url: productUrl,
          price: salePrice(product.price, product.discountPercent),
          priceCurrency: 'EGP',
          availability: product.available ? 'https://schema.org/InStoreOnly' : 'https://schema.org/OutOfStock',
          seller: {
            '@type': 'ClothingStore',
            '@id': `${storeUrl}#store`,
            name: store[locale],
            url: storeUrl,
            address: {
              '@type': 'PostalAddress',
              streetAddress: (ar ? store.addressAr : store.addressEn) || undefined,
              addressLocality: area?.[locale] || (ar ? 'القاهرة' : 'Cairo'),
              addressCountry: 'EG',
            },
          },
          description: ar
            ? 'الشراء من المحل مباشرة. تأكّد من السعر والتوفّر قبل الزيارة.'
            : 'Purchase directly in the store. Confirm price and availability before visiting.',
        },
      },
    ],
  } : null;

  return <>{schema && <JsonLd data={schema} />}<ProductProfile locale={locale} id={id} initialCatalog={catalog} /></>;
}
