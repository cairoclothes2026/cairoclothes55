import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { areas } from '@/lib/catalog';
import { getPublicCatalog } from '@/lib/catalog-server';
import { homePath } from '@/lib/home-path';
import { absoluteSiteUrl, canIndexHome, canIndexSite, categoryLabels } from '@/lib/site-seo';

function entry(path: string, updatedAt?: string): MetadataRoute.Sitemap[number] {
  const url = absoluteSiteUrl(path)!;
  const lastModified = updatedAt && Number.isFinite(Date.parse(updatedAt)) ? new Date(updatedAt) : undefined;
  // English links redirect on external entry. Only list stable public landing URLs.
  return { url, ...(lastModified && { lastModified }) };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  if (!canIndexHome()) return [];

  const entries = [entry(homePath('ar')), entry('/ar/about')];
  if (!canIndexSite()) return entries;
  const catalog = await getPublicCatalog();
  if (catalog?.source !== 'database') return entries;

  const storeIds = new Set<string>();
  const categories = new Set<string>();
  const locations = new Set<string>();
  if (catalog.stores.length) entries.push(entry('/ar/stores'));
  for (const store of catalog.stores) {
    if (!store.slug) continue;
    storeIds.add(store.id);
    locations.add(store.areaId);
    entries.push(entry(`/ar/stores/${encodeURIComponent(store.slug)}`));
  }
  for (const product of catalog.products) {
    if (!product.id || !storeIds.has(product.storeId)) continue;
    categories.add(product.category);
    locations.add(product.areaId);
    entries.push(entry(`/ar/products/${encodeURIComponent(product.id)}`, product.updatedAt));
  }
  for (const category of Object.keys(categoryLabels)) {
    if (categories.has(category)) entries.push(entry(`/ar/${category}`));
  }
  for (const area of areas) {
    if (locations.has(area.id)) entries.push(entry(`/ar/locations/${area.id}`));
  }
  return entries;
}
