import type { Locale } from '@/lib/catalog';
import type { categoryResults } from '@/lib/category-filters';
import { formatNumber } from '@/lib/number-format';
import './category-filters.css';

type Props = {
  locale: Locale;
  path: string;
  results: ReturnType<typeof categoryResults>;
};

export function CategoryFilters({ locale, path, results }: Props) {
  const ar = locale === 'ar';
  const { filters, sizes, districts, active, total, max, error } = results;
  return (
    <form action={path} method="get" className="cc-category-filters" aria-label={ar ? 'تصفية القطع' : 'Filter pieces'}>
      <label>
        {ar ? 'المنطقة' : 'Area'}
        <select name="area" defaultValue={filters.area ?? ''}>
          <option value="">{ar ? 'كل المناطق' : 'All areas'}</option>
          {districts.map(a => <option key={a.id} value={a.id}>{a[locale]}</option>)}
        </select>
      </label>
      <label>
        {ar ? 'المقاس' : 'Size'}
        <select name="size" defaultValue={filters.size ?? ''}>
          <option value="">{ar ? 'كل المقاسات' : 'All sizes'}</option>
          {sizes.map(size => <option dir="auto" key={size} value={size}>{size === '5XL+' ? (ar ? 'أكبر من 4XL' : 'Larger than 4XL') : size}</option>)}
        </select>
      </label>
      <label>
        {ar ? 'أقصى سعر (ج.م)' : 'Max price (EGP)'}
        <input name="max" inputMode="decimal" maxLength={16} dir="ltr"
          defaultValue={filters.maxPrice === undefined ? max : formatNumber(filters.maxPrice, locale)}
          placeholder={ar ? 'بدون حد' : 'No limit'} aria-invalid={error === 'price' || undefined}
          aria-describedby={error === 'price' ? 'cc-category-error' : undefined} />
      </label>
      <label className="cc-category-stock">
        <input type="checkbox" name="available" value="1" defaultChecked={filters.onlyAvailable} />
        {ar ? 'المتاح فقط' : 'In stock only'}
      </label>
      <button className="visit-button" type="submit">{ar ? 'تطبيق التصفية' : 'Apply filters'}</button>
      <div className="cc-category-summary">
        {!error && <strong role="status">{ar ? 'عدد النتائج' : 'Results'} · {formatNumber(total, locale)}</strong>}
        {(active || error) && <a href={path}>{ar ? 'مسح التصفية' : 'Clear filters'}</a>}
      </div>
      {error && (
        <p id="cc-category-error" role="alert">
          {error === 'price'
            ? ar ? 'أدخل سعرًا صحيحًا بالجنيه، مثل ٥٠٠ أو ٤٩٩٫٩٥.' : 'Enter a price in EGP, such as 500 or 499.95.'
            : ar ? 'بعض الاختيارات غير متاحة. غيّر التصفية أو امسحها.' : 'Some options are unavailable. Change or clear your filters.'}
        </p>
      )}
    </form>
  );
}
