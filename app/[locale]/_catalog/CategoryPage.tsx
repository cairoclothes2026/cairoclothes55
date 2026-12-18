import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { CategoryEmptyState } from '@/components/CategoryEmptyState';
import { CategoryProductCard } from '@/components/CategoryProductCard';
import { JsonLd } from '@/components/JsonLd';
import { PageBrand } from '@/components/PageBrand';
import type { Locale, Product } from '@/lib/catalog';
import { getCategoryCatalog } from '@/lib/catalog-server';
import { categoryPath, categoryResults, type CategoryQuery } from '@/lib/category-filters';
import { CategoryFilters } from './CategoryFilters';
import { homePath } from '@/lib/home-path';
import { absoluteSiteUrl, catalogMetadata, categoryLabels, shouldIndexPage } from '@/lib/site-seo';

type Category = Product['category'];
export type CategoryProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<CategoryQuery>;
};

const descriptions = {
  men: {
    ar: 'تصفّح الملابس الرجالية في محلات القاهرة، وقارن الأسعار والمقاسات قبل زيارة المحل.',
    en: "Explore men's clothing in Cairo stores and compare prices and sizes before you visit.",
  },
  women: {
    ar: 'اكتشفي الملابس النسائية في محلات القاهرة، وقارني الأسعار والمقاسات واختاري المحل المناسب.',
    en: "Discover women's clothing in Cairo, compare prices and sizes, and find a store to visit.",
  },
  kids: {
    ar: 'ابحث عن ملابس الأطفال في محلات القاهرة، وراجع الأسعار والمقاسات مع المحل قبل الزيارة.',
    en: "Find kids' clothing in Cairo and check prices and sizes with the store before visiting.",
  },
};

const categoryView = cache(async (
  category: Category, locale: Locale, rawPage: CategoryQuery['page'],
  area: CategoryQuery['area'], size: CategoryQuery['size'], max: CategoryQuery['max'], available: CategoryQuery['available'],
) => {
  const catalog = await getCategoryCatalog(category);
  const results = categoryResults(catalog?.products ?? [], catalog?.areas ?? [], { page: rawPage, area, size, max, available });
  const { page, pages, filters, active, error } = results;
  const filtered = active || !!error;
  // A stale last page can disappear when a product is unpublished. Retain the
  // selected filters when returning to page one instead of widening the results.
  if (!page || (catalog && page > 1 && page > pages)) {
    redirect(`/${locale}${categoryPath(category, 1, error ? {} : filters)}`);
  }
  if (!filtered && [area, size, max, available].some(value => value !== undefined)) {
    redirect(`/${locale}${categoryPath(category, page)}`);
  }
  const ar = locale === 'ar';
  const label = categoryLabels[category][locale];
  const heading = ar ? `${label} في القاهرة` : `${label} in Cairo`;
  const title = page === 1 ? heading : `${heading} — ${ar ? 'صفحة' : 'Page'} ${page}`;
  return {
    catalog, locale, ar, label, title, description: descriptions[category][locale], results,
    path: categoryPath(category, filtered ? 1 : page),
    index: !filtered && shouldIndexPage(catalog, results.total > 0),
  };
});

async function readCategory(category: Category, { params, searchParams }: CategoryProps) {
  const [{ locale }, { page, area, size, max, available }] = await Promise.all([params, searchParams]);
  if (locale !== 'ar' && locale !== 'en') notFound();
  await connection();
  return categoryView(category, locale, page, area, size, max, available);
}

export async function categoryMetadata(category: Category, props: CategoryProps) {
  return catalogMetadata(await readCategory(category, props));
}

export async function CategoryPage({ category, ...props }: CategoryProps & { category: Category }) {
  const { catalog, locale, ar, label, title, description, results, path, index } = await readCategory(category, props);
  const { visible, page, pages, filters, active, error } = results;
  const url = absoluteSiteUrl(`/${locale}${path}`);
  const schema = index && url ? {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: ar ? 'الرئيسية' : 'Home', item: absoluteSiteUrl(homePath(locale)) },
          { '@type': 'ListItem', position: 2, name: label, item: url },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: title, description, url,
        inLanguage: ar ? 'ar-EG' : 'en-EG',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: visible.map((product, i) => ({
            '@type': 'ListItem', position: i + 1, name: product[locale],
            url: absoluteSiteUrl(`/${locale}/products/${encodeURIComponent(product.id)}`),
          })),
        },
      },
    ],
  } : null;

  return (
    <main dir={ar ? 'rtl' : 'ltr'} className="cc-category-page">
      {schema && <JsonLd data={schema} />}
      <header className="cc-catalog-header"><PageBrand locale={locale} /></header>
      <h1>{label}</h1>
      <p className="cc-category-description">{description}</p>
      {catalog?.source === 'demo' && <p className="cc-demo-notice">{ar ? 'نسخة تجريبية.' : 'Demo version.'}</p>}
      {catalog && catalog.products.length > 0 && (
        <CategoryFilters locale={locale} path={`/${locale}/${category}`} results={results} />
      )}
      <section className="cc-products-grid" aria-label={label}>
        {!catalog ? (
          <p className="cc-data-message is-error" role="alert">
            {ar ? 'تعذّر تحميل المنتجات. حاول تحديث الصفحة.' : 'Could not load products. Please refresh the page.'}
          </p>
        ) : visible.length ? visible.map(product => (
          <CategoryProductCard key={product.id} product={product} locale={locale} stores={catalog.stores} areas={catalog.areas} />
        )) : catalog.products.length === 0 ? <CategoryEmptyState locale={locale} /> : !error && active && (
          <p className="cc-filter-empty">
            {ar ? 'لا توجد قطع تطابق اختياراتك. جرّب مقاسًا أو منطقة أخرى، أو ارفع الحد الأقصى للسعر.' :
              'No pieces match your filters. Try another size or area, or increase the maximum price.'}
          </p>
        )}
      </section>
      {pages > 1 && (
        <nav aria-label={ar ? 'صفحات المنتجات' : 'Product pages'} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBlock: 24 }}>
          {page > 1 && <a className="visit-button" rel="prev" href={`/${locale}${categoryPath(category, page - 1, filters)}`}>{ar ? 'السابق' : 'Previous'}</a>}
          <span aria-current="page">{ar ? `صفحة ${page} من ${pages}` : `Page ${page} of ${pages}`}</span>
          {page < pages && <a className="visit-button" rel="next" href={`/${locale}${categoryPath(category, page + 1, filters)}`}>{ar ? 'التالي' : 'Next'}</a>}
        </nav>
      )}
    </main>
  );
}
