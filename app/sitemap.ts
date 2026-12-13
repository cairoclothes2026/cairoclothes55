import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { homePath } from '@/lib/home-path';
import { getPublicCatalog } from '@/lib/catalog-server';
import { absoluteSiteUrl, canIndexHome, canIndexSite } from '@/lib/site-seo';

const AREA_SLUGS = ['nasr-city', 'new-cairo', 'heliopolis', 'maadi', 'mohandessin', 'zamalek', 'downtown', '6-october', 'giza'] as const;
const CATEGORIES = ['women', 'men', 'kids'] as const;

function entry(path: string): MetadataRoute.Sitemap[number] {
  // The caller has already checked that the production origin is configured.
  return { url: absoluteSiteUrl(path)! };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  if (!canIndexHome()) return [];
  const catalog = await getPublicCatalog();

  // Always include homepage for production origin
  const entries: MetadataRoute.Sitemap = [
    entry(homePath('ar')),
    entry('/ar/about'),
  ];

  // If we have real database content, include all dynamic routes
  if (canIndexSite() && catalog?.source === 'database') {
    if (catalog.stores.length > 0) entries.push(entry('/ar/stores'));

    for (const store of catalog.stores) {
      entries.push(entry(`/ar/stores/${encodeURIComponent(store.slug)}`));
    }

    for (const product of catalog.products) {
      entries.push(entry(`/ar/products/${encodeURIComponent(product.id)}`));
    }

    // Only include category pages with published products
    for (const category of CATEGORIES) {
      const productsInCategory = catalog.products.filter(p => p.category === category);
      if (productsInCategory.length > 0) {
        entries.push(entry(`/ar/${category}`));
      }
    }

    // Only include location pages with stores or products
    for (const areaSlug of AREA_SLUGS) {
      const storesInArea = catalog.stores.filter(s => s.areaId === areaSlug);
      const productsInArea = catalog.products.filter(p => p.areaId === areaSlug);
      if (storesInArea.length > 0 || productsInArea.length > 0) {
        entries.push(entry(`/ar/locations/${areaSlug}`));
      }
    }
  }

  return entries;
}
