import type { Area, Locale, Product, Store } from './catalog';
import { salePrice } from './number-format';

// Google's clothing category covers all three departments. The department
// remains localized in the visible page and its breadcrumbs.
export const clothingCategory = {
  '@type': 'CategoryCode',
  inCodeSet: 'https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt',
  codeValue: '1604',
} as const;

export function listingDescription(
  product: Pick<Product, 'ar' | 'en' | 'descriptionAr' | 'descriptionEn' | 'sizes'>,
  store: Pick<Store, 'ar' | 'en'>,
  locale: Locale,
) {
  const ar = locale === 'ar';
  const description = (ar ? product.descriptionAr : product.descriptionEn)?.trim();
  if (description) return description;
  const name = ar ? `${product.ar} لدى ${store.ar}` : `${product.en} at ${store.en}`;
  if (!product.sizes.length) return name;
  return ar ? `${name}. المقاسات التي ذكرها المحل هي ${product.sizes.join('، ')}.`
    : `${name}. Sizes listed by the store include ${product.sizes.join(', ')}.`;
}

/** Keep the same business identity on the store, its products and the home page. */
export function storeIdentity(store: Store, area: Area | undefined, locale: Locale, url: string) {
  return {
    '@type': 'ClothingStore',
    '@id': `${url}#store`,
    name: store[locale],
    url,
    address: {
      '@type': 'PostalAddress',
      streetAddress: (locale === 'ar' ? store.addressAr || store.addressEn : store.addressEn || store.addressAr) || undefined,
      addressLocality: area?.[locale] || undefined,
      addressCountry: 'EG',
    },
  };
}

export function purchaseGuidance(available: boolean, locale: Locale) {
  if (!available) return locale === 'ar'
    ? 'القطعة غير متاحة حاليًا. اسأل المحل عن إمكانية توفيرها بمقاسك.'
    : 'This item is currently unavailable. Ask the store if it can get your size.';
  return locale === 'ar'
    ? 'الشراء من المحل مباشرة. تأكّد من السعر وتوفّر مقاسك قبل الزيارة.'
    : 'Buy directly from the store. Confirm the price and availability of your size before visiting.';
}

export function inStoreOffer(
  product: Pick<Product, 'price' | 'discountPercent' | 'available'>,
  url: string,
  seller: ReturnType<typeof storeIdentity>,
  locale: Locale,
) {
  const price = salePrice(product.price, product.discountPercent);
  return {
    '@type': 'Offer',
    url,
    price,
    priceCurrency: 'EGP',
    // Only the original, crossed-out amount gets a priceType. The active price stays on Offer.
    priceSpecification: price < product.price ? {
      '@type': 'UnitPriceSpecification',
      priceType: 'https://schema.org/StrikethroughPrice',
      price: product.price,
      priceCurrency: 'EGP',
    } : undefined,
    availability: product.available ? 'https://schema.org/InStoreOnly' : 'https://schema.org/OutOfStock',
    seller,
    description: purchaseGuidance(product.available, locale),
  };
}
