import { StoreAreaSelect } from './StoreAreaSelect';
import { StoreAddress } from './StoreAddress';
import { CatalogRetry } from './CatalogRetry';
import type { DirectoryCategory } from '@/lib/directory-inventory';

import { DemoNotice } from '@/components/home/HomeSections';
import { PageBrand } from '@/components/PageBrand';
import { CatalogImage } from '@/components/CatalogImage';
import '@/components/home/home.css';
import './store-directory-area.css';
import type { CatalogData, Locale } from '@/lib/catalog';

const filters = [
  { id: 'all', ar: 'الكل', en: 'All' },
  { id: 'men', ar: 'رجالي', en: 'Men' },
  { id: 'women', ar: 'نسائي', en: 'Women' },
  { id: 'kids', ar: 'أطفال', en: 'Kids' },
] as const;

type DirectoryProps = {
  locale: Locale;
  catalog: CatalogData | null;
  category: DirectoryCategory;
  area?: string;
  stale?: boolean;
  children?: React.ReactNode;
};

export function StoreDirectory({ locale, catalog, category, area: selectedArea, stale, children }: DirectoryProps) {
  const ar = locale === 'ar';
  const isDemo = catalog?.source === 'demo';
  const areas = catalog?.areas ?? [];
  const stores = stale ? [] : catalog?.stores ?? [];

  return (
    <>
      <DemoNotice locale={locale} isDemo={isDemo} />
      <main className="directory" dir={ar ? 'rtl' : 'ltr'}>
        <header className="cc-catalog-header"><PageBrand locale={locale} /></header>
        <div className="eyebrow dark"><span/> {ar ? 'دليل القاهرة' : 'CAIRO DIRECTORY'}</div>
        <h1>{ar ? 'محلات تستحق الاكتشاف' : 'Stores worth discovering'}</h1>
        <form method="get" action={`/${locale}/stores`} className="cc-directory-tools" aria-label={ar ? 'تصفية المحلات' : 'Filter stores'}>
          <StoreAreaSelect locale={locale} areas={areas} area={stale ? undefined : selectedArea} />
          {selectedArea && !stale && <input type="hidden" name="area" value={selectedArea} />}
          <div className="cc-directory-filter" role="group" aria-label={ar ? 'فلترة المحلات حسب الفئة' : 'Filter stores by category'}>
            {filters.map(({ id, ...labels }) => (
              <button key={id} type="submit" name={id === 'all' ? undefined : 'category'} value={id} aria-pressed={category === id}>
                {labels[locale]}
              </button>
            ))}
          </div>
        </form>
        {(selectedArea || category !== 'all') && <a className="cc-directory-reset" href={`/${locale}/stores`}>
          {ar ? 'عرض كل المحلات' : 'Show all stores'}
        </a>}
        {!catalog && <CatalogRetry ar={ar} resource="stores" />}
        {catalog && <p className={stores.length ? 'cc-sr' : 'cc-data-message'} role="status">
          {stores.length ? (ar ? `عدد المحلات المعروضة ${stores.length}` : `Stores shown: ${stores.length}`)
            : stale ? (ar ? 'هذه المنطقة غير متاحة حاليًا. اختر منطقة أخرى.' : 'This area is no longer available. Choose another area.')
              : selectedArea ? (ar ? 'لا توجد محلات تطابق اختيارك في هذه المنطقة.' : 'No stores match your selection in this area.')
                : category === 'all' ? (ar ? 'لا توجد محلات منشورة حاليًا.' : 'There are no published stores yet.')
                  : (ar ? 'لا توجد محلات تعرض هذه الفئة حاليًا.' : 'No stores currently list this category.')}
        </p>}
        <div className="directory-grid cc-store-tiles">
          {stores.map((store, position) => {
            const area = areas.find((item) => item.id === store.areaId)?.[locale];
            const description = ar ? store.descriptionAr : store.descriptionEn;
            return (
              <a key={store.id} href={`/${locale}/stores/${encodeURIComponent(store.slug)}`} className="directory-card">
                <CatalogImage priority={position === 0} nearViewport={position >= 6} image={store.image} width={560} height={420} sizes="(max-width: 1280px) 31vw, 396px" alt="" />
                <div>
                  <h2><bdi>{store[locale]}</bdi></h2>
                  <StoreAddress locale={locale} area={area} store={store} />
                  {description && <p className="cc-store-description">{description}</p>}
                  <b>{store.products} {ar ? 'قطعة' : store.products === 1 ? 'piece' : 'pieces'}</b>
                </div>
              </a>
            );
          })}
        </div>
        {children}
      </main>
    </>
  );
}
