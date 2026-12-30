import type { Locale } from './catalog';
import { formatNumber } from './number-format';
import type { OnlineShop } from './online-merchant';

export type OrderLine = { id: string; size: string; quantity: number };
export const maxQuantity = 10;
export const maxLines = 5;

// Resolve every selection against the server-provided stock. Never accept
// a price, recipient or product name from the cart or a preview session.
export function reviewOrder(shop: OnlineShop, selection: OrderLine[], locale: Locale) {
  if (!/^[1-9]\d{7,14}$/.test(shop.digits) || !selection.length || selection.length > maxLines) return null;
  const ar = locale === 'ar';
  const money = (n: number) => formatNumber(n, locale) + (ar ? ' ج.م' : ' EGP');
  const lines = [];
  const seen = new Set<string>();
  let total = 0;
  for (const { id, size, quantity } of selection) {
    const item = shop.items.find(p => p.id === id);
    if (!item || !item.sizes.includes(size) || !Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) return null;
    const key = id + ':' + size;
    if (seen.has(key)) return null;
    seen.add(key);
    const subtotal = Math.round(item.price * 100) * quantity;
    total += subtotal;
    const name = item[locale].trim().replace(/\s+/g, ' ');
    lines.push({ key, name, size, quantity, subtotal: money(subtotal / 100) });
  }
  const amount = money(total / 100);
  const message = [
    ar ? 'أهلًا، أود طلب القطع التالية من ' + shop.ar : 'Hello, I would like to order the following from ' + shop.en,
    ...lines.map(line => [line.name, line.size, '× ' + line.quantity, line.subtotal].join(' · ')),
    (ar ? 'إجمالي القطع قبل التوصيل ' : 'Subtotal before delivery ') + amount,
    ar ? 'برجاء تأكيد التوفر وتكلفة التوصيل.' : 'Please confirm availability and delivery costs.',
  ].join('\n');
  const url = new URL('https://wa.me/' + shop.digits);
  url.searchParams.set('text', message);
  return { lines, amount, message, href: url.href };
}
