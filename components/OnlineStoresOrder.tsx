'use client';

import { useState } from 'react';
import type { Locale } from '@/lib/catalog';
import { formatNumber } from '@/lib/number-format';
import type { OnlineShop } from '@/lib/online-merchant';
import { maxLines, maxQuantity, reviewOrder, type OrderLine } from '@/lib/online-orders';
import { CatalogImage } from './CatalogImage';
import { PageBrand } from './PageBrand';
import { StoreAddress } from './StoreAddress';

export function OnlineStoresOrder({ shop, locale }: { shop: OnlineShop; locale: Locale }) {
  const ar = locale === 'ar';
  const t = (arabic: string, english: string) => ar ? arabic : english;
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const draft = reviewOrder(shop, lines, locale);
  const quantities = Array.from({ length: maxQuantity }, (_, i) => i + 1);
  const path = '/online-stores?shop=order-' + encodeURIComponent(shop.slug);

  function change(next: OrderLine[]) {
    setLines(next);
    setReviewing(false);
  }

  return <main className="online-market" dir={ar ? 'rtl' : 'ltr'} lang={locale}>
    <header>
      <PageBrand locale={locale} />
      <a href={'/' + (ar ? 'en' : 'ar') + path}>{ar ? 'English' : 'العربية'}</a>
    </header>
    <div className="online-wrap">
      <a href={'/' + locale + '/online-stores'}>{t('كل المتاجر', 'All stores')}</a>
      <h1><bdi>{shop[locale]}</bdi></h1>
      <StoreAddress locale={locale} area={shop.area[locale]} store={shop} />
      <p className="online-notice">{t(
        'اختار القطع وراجع الطلب. هتفتَح لك رسالة واتساب تبعتها بنفسك للمحل لتأكيد التوفر والتوصيل. مفيش دفع على الموقع.',
        'Choose your items and review the request. You send the WhatsApp draft yourself to confirm stock and delivery with the shop. No payment is taken here.',
      )}</p>
      <div className="online-grid">{shop.items.map((item, position) => {
        const remaining = item.sizes.filter(s => !lines.some(line => line.id === item.id && line.size === s));
        const full = lines.length >= maxLines || !remaining.length;
        return <article className="online-card" key={item.id}>
          <CatalogImage image={item.image} width={420} height={525} alt={item[locale]}
            priority={position === 0} nearViewport={position >= 6} />
          <div>
            <h2><bdi>{item[locale]}</bdi></h2>
            <strong>{formatNumber(item.price, locale)} {t('ج.م', 'EGP')}</strong>
            <button type="button" className="online-action" disabled={full}
              onClick={() => change([...lines, { id: item.id, size: remaining[0], quantity: 1 }])}>
              {!remaining.length ? t('في الطلب', 'Added') : t('أضف للطلب', 'Add item')}
            </button>
          </div>
        </article>;
      })}</div>
      <section className="online-box online-basket">
        <h2 aria-live="polite">{t('طلبك', 'Your request')} ({lines.length}/{maxLines})</h2>
        {!lines.length && <p>{t('أضف قطعة لتحديد المقاس والكمية.', 'Add an item to choose its size and quantity.')}</p>}
        {draft && <>
          {lines.map((line, index) => {
            const item = shop.items.find(p => p.id === line.id)!;
            const update = (edit: Partial<OrderLine>) => change(lines.map((row, i) => index === i ? { ...row, ...edit } : row));
            return <fieldset key={draft.lines[index].key}>
              <legend><bdi>{item[locale]}</bdi> · {draft.lines[index].subtotal}</legend>
              <label>{t('المقاس', 'Size')}
                <select value={line.size} onChange={e => update({ size: e.target.value })}>
                  {item.sizes.map(size => <option key={size}
                    disabled={lines.some((row, i) => i !== index && row.id === line.id && row.size === size)}>{size}</option>)}
                </select>
              </label>
              <label>{t('الكمية', 'Quantity')}
                <select value={line.quantity} onChange={e => update({ quantity: Number(e.target.value) })}>
                  {quantities.map(quantity => <option key={quantity}>{quantity}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => change(lines.filter((_, i) => i !== index))}>{t('إزالة', 'Remove')}</button>
            </fieldset>;
          })}
          <strong aria-live="polite">{t('الإجمالي قبل التوصيل', 'Subtotal before delivery')} · {draft.amount}</strong>
          {reviewing ? <>
            <p className="online-draft" role="status">{draft.message}</p>
            <a className="cc-whatsapp" href={draft.href} target="_blank" rel="noopener noreferrer nofollow">
              {t('تأكيد وفتح واتساب', 'Confirm and open WhatsApp')}
            </a>
          </> : <button type="button" className="online-action" onClick={() => setReviewing(true)}>
            {t('مراجعة الطلب', 'Review request')}
          </button>}
        </>}
      </section>
    </div>
  </main>;
}
