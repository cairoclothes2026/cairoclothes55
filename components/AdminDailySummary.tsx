import { dailySummary, type DailyInputs } from '@/lib/admin-daily';
import type { Locale } from '@/lib/catalog';
import { formatNumber, numberLocale } from '@/lib/number-format';

type Props = DailyInputs & { locale: Locale; oldest?: () => void; openHealth: () => void };

export function AdminDailySummary({locale, oldest, openHealth, ...input}: Props) {
  const t = (ar: string, en: string) => locale === 'ar' ? ar : en;
  const number = (n: number) => formatNumber(n, locale);
  const stamp = (time: number) => new Intl.DateTimeFormat(numberLocale(locale), {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo',
  }).format(time);
  const { photos, health, total, time, submitted } = input;
  const { overdue, today, checks, passed, actions } = dailySummary(input);
  const tips = {
    health: t('أعد فحص الصفحات المتعذّرة وتأكد من ظهور المنتجات.', 'Recheck unavailable pages and confirm products are visible.'),
    delayed: t('ابدأ بالطلبات الأقدم التي مرّ عليها يوم.', 'Start with the oldest applications waiting a day or more.'),
    pending: t('راجع طلبات المحلات المعلّقة.', 'Review pending store applications.'),
    cleanup: t('تحقق من الصور المشتركة قبل أي تنظيف.', 'Check shared image references before cleanup.'),
    photos: t('راجع تنبيهات الصور وأعد فحص المنتجات المتأثرة.', 'Review the photo alerts and recheck affected products.'),
    more: t('حمّل بقية تنبيهات الصور لاكتمال العدد.', 'Load the remaining photo alerts to complete the count.'),
    retry: t('أعد تحميل تنبيهات الصور.', 'Retry loading photo alerts.'),
    check: t('افحص الصفحات العامة من هذا الجهاز.', 'Check public pages from this device.'),
    slow: t('أعد قياس الصفحات التي استغرقت أكثر من 3 ثوانٍ.', 'Retest pages that took over 3 seconds.'),
  };
  const photoCount = today === undefined
    ? photos === undefined ? t('جارٍ التحميل…', 'Loading…') : t('غير متاح', 'Unavailable')
    : photos?.complete ? number(today) : t(`${number(today)} حتى الآن`, `${number(today)} loaded`);
  return <section className="admin-state" aria-labelledby="daily-title">
    <h3 id="daily-title">{t('ملخص اليوم', 'Today’s summary')}</h3>
    <p className="admin-review-footnote">{stamp(time)} · {t('توقيت القاهرة', 'Cairo time')}</p>
    <div className="admin-review-details">
      <p>{t('إجمالي الطلبات المعلّقة', 'All pending applications')} · <b>{number(total)}</b></p>
      <p>{t('منذ 24 ساعة أو أكثر', 'Waiting 24 hours or more')}
        {submitted.length < total && t(' في هذه الصفحة', ' on this page')} · <b>{number(overdue)}</b></p>
      <p>{t('تنبيهات فشل الصور اليوم', 'Photo failure alerts today')} · <b>{photoCount}</b>
        {photos && <small> · {stamp(photos.time)}</small>}</p>
      <p>{t('فحوص ناجحة في آخر جولة', 'Passed in the latest check')}
        {' · '}<b>{health && checks ? <><bdi>{passed}/{checks}</bdi> · {stamp(health.time)}</> : t('لم تفحص اليوم', 'Not checked today')}</b></p>
    </div>
    {actions.length > 0 && <ol>{actions.map(action => <li key={action}>{tips[action]}</li>)}</ol>}
    <div className="admin-review-actions">
      {oldest && <button type="button" className="outline-btn" onClick={oldest}>{t('عرض أقدم الطلبات', 'View oldest requests')}</button>}
      <button type="button" className="outline-btn" onClick={openHealth}>{t('حالة الموقع', 'Site health')}</button>
    </div>
  </section>;
}
