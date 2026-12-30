import type { CatalogData } from './catalog';
import { filterDemoProducts, filterDemoStores } from './demo-filter';
import { salePrice } from './number-format';
import { whatsappNumber } from './whatsapp';

// Server configuration for the first consenting shop. The public catalog alone
// never enables orders. See docs/online-orders-AR.md for activation and removal.
export type Enrollment = { slug: string; contactDigest: string };
export const onlineMerchant: Enrollment | null = null;

export async function approvedShop(enrollment: Enrollment | null, catalog: CatalogData | null) {
  if (!enrollment || catalog?.source !== 'database') return null;
  const store = filterDemoStores(catalog.stores).find(s => s.slug === enrollment.slug);
  if (!store) return null;
  const digits = whatsappNumber(store.whatsapp || '');
  const area = catalog.areas.find(a => a.id === store.areaId);
  if (!digits || !area) return null;
  const key = new TextEncoder().encode(store.id + ':' + digits);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', key));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (hash !== enrollment.contactDigest) return null;

  const items = filterDemoProducts(catalog.products).flatMap(product => {
    if (product.storeId !== store.id || !product.available) return [];
    const price = salePrice(product.price, product.discountPercent);
    const sizes = [...new Set(product.sizes.map(size => size.trim()).filter(Boolean))];
    if (!sizes.length || !Number.isFinite(price) || price <= 0 || price > product.price) return [];
    const { id, ar, en, image } = product;
    return [{ id, ar, en, image, price, sizes }];
  });
  if (!items.length) return null;
  const { slug, ar, en, addressAr, addressEn } = store;
  return { slug, ar, en, addressAr, addressEn, area, digits, items };
}

export type OnlineShop = NonNullable<Awaited<ReturnType<typeof approvedShop>>>;
