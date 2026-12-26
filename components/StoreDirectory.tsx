import { homePath } from '@/lib/home-path';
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
        <a className="back-home" href={homePath(locale)} aria-label={ar ? 'العودة للاكتشاف' : 'Back to discovery'}>← {ar ? 'العودة للاكتشاف' : 'Back to discovery'}</a>
        <div className="eyebrow dark"><span/> {ar ? 'دليل القاهرة' : 'CAIRO DIRECTORY'}</div>
        <h1>{ar ? 'محلات تستحق الاكتشاف' : 'Stores worth discovering'}</h1>
        <form method="get" action={`/${locale}/stores`} className="cc-directory-tools" aria-label={ar ? 'تصفية المحلات' : 'Filter stores'}>
          <div className="cc-directory-area">
            <label htmlFor="cc-directory-district">{ar ? 'المنطقة' : 'Area'}</label>
            <select id="cc-directory-district" name="area" defaultValue={stale ? '' : selectedArea ?? ''} disabled={!areas.length}>
              <option value="">{ar ? 'كل المناطق' : 'All areas'}</option>
              {areas.map(item => <option key={item.id} value={item.id}>{item[locale]}</option>)}
            </select>
            <button type="submit" name={category === 'all' ? undefined : 'category'} value={category} disabled={!areas.length}>
              {ar ? 'تطبيق' : 'Apply'}
            </button>
          </div>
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
        {!catalog && <p className="cc-data-message is-error" role="alert">{ar ? 'تعذر تحميل المحلات من قاعدة البيانات. حاول تحديث الصفحة.' : 'We could not load stores from the database. Please refresh the page.'}</p>}
        {catalog && <p className={stores.length ? 'cc-sr' : 'cc-data-message'} role="status">
          {stores.length ? (ar ? `عدد المحلات المعروضة ${stores.length}` : `Stores shown: ${stores.length}`)
            : stale ? (ar ? 'هذه المنطقة غير متاحة حاليًا. اختر منطقة أخرى.' : 'This area is no longer available. Choose another area.')
              : selectedArea ? (ar ? 'لا توجد محلات تطابق اختيارك في هذه المنطقة.' : 'No stores match your selection in this area.')
                : category === 'all' ? (ar ? 'لا توجد محلات منشورة حاليًا.' : 'There are no published stores yet.')
                  : (ar ? 'لا توجد محلات تعرض هذه الفئة حاليًا.' : 'No stores currently list this category.')}
        </p>}
        <div className="directory-grid">
          {stores.map((store) => {
            const area = areas.find((item) => item.id === store.areaId)?.[locale];
            const street = (ar ? store.addressAr : store.addressEn)?.trim() || store.addressAr?.trim() || store.addressEn?.trim();
            const address = [street, area && !street?.toLowerCase().includes(area.toLowerCase()) ? area : null]
              .filter(Boolean).join(ar ? '، ' : ', ');
            const description = ar ? store.descriptionAr : store.descriptionEn;
            return (
              <a key={store.id} href={`/${locale}/stores/${store.slug}`} className="directory-card">
                <CatalogImage image={store.image} width={560} height={420} sizes="(max-width: 600px) 46vw, (max-width: 880px) 30vw, 240px" alt="" />
                <div>
                  <h2><bdi>{store[locale]}</bdi></h2>
                  {address && <p className="cc-directory-address">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.8" />
                    </svg>
                    <bdi>{address}</bdi>
                  </p>}
                  {description && <p>{description}</p>}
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
