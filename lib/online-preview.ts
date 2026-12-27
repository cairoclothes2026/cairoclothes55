import type { Locale } from './catalog';

export type PreviewName = Record<Locale, string>;
export type PreviewItem = { id: string; name: PreviewName; price: number; image: string };
export type PreviewShop = { id: string; areaId: string; name: PreviewName; items: PreviewItem[] };
export type PreviewOrder = {
  id: string; customerId: string; shopId: string; shop: PreviewName; item: PreviewName; quantity: number;
  unitPrice: number; size: string; date: string; confirmed: boolean;
};
export type PreviewState = { shops: PreviewShop[]; orders: PreviewOrder[] };
export const initialPreview: PreviewState = {
  shops: [
    { id: 'studio', areaId: 'downtown', name: { ar: 'استوديو وسط البلد', en: 'Downtown Studio' }, items: [
      { id: 'blazer', name: { ar: 'بليزر كحلي', en: 'Navy blazer' }, price: 1250, image: '/images/category-men.webp' },
      { id: 'burgundy', name: { ar: 'بليزر نبيتي', en: 'Burgundy blazer' }, price: 1150, image: '/images/category-women.webp' }
    ] },
    { id: 'junior', areaId: 'heliopolis', name: { ar: 'خطوة صغيرة', en: 'Little Steps' }, items: [
      { id: 'cardigan', name: { ar: 'كارديجان أطفال', en: 'Kids’ cardigan' }, price: 450, image: '/images/category-kids.webp' }
    ] },
    { id: 'maadi-mode', areaId: 'maadi', name: { ar: 'معادي مود', en: 'Maadi Mode' }, items: [
      { id: 'blouse', name: { ar: 'بلوزة كاجوال', en: 'Casual blouse' }, price: 800, image: '/images/category-women.webp' }
    ] }
  ],
  orders: []
};

export type PreviewAccess = {
  role: 'admin' | 'merchant' | 'customer';
  userId: string;
  stores: Pick<PreviewShop, 'id' | 'name' | 'areaId'>[];
};
export type Panel = 'browse' | 'orders' | 'merchant' | 'admin';

export function allowedPanel(access: PreviewAccess | null, panel: Panel) {
  switch (panel) {
    case 'browse': return true;
    case 'orders': return access?.role === 'customer';
    case 'merchant': return access?.role === 'merchant' && access.stores.length > 0;
    case 'admin': return access?.role === 'admin';
    default: return false;
  }
}

export function managedShops(access: PreviewAccess | null, drafts: PreviewShop[]): PreviewShop[] {
  if (access?.role !== 'merchant') return [];
  return access.stores.map(store => ({
    ...store,
    items: drafts.find(draft => draft.id === store.id)?.items ?? [],
  }));
}

export function panelOrders(access: PreviewAccess | null, panel: Panel, orders: PreviewOrder[], shopId?: string) {
  if (!access || !allowedPanel(access, panel)) return [];
  if (panel === 'admin') return orders;
  if (panel === 'orders') return orders.filter(o => o.customerId === access.userId);
  if (panel === 'merchant' && access.stores.some(store => store.id === shopId)) {
    return orders.filter(o => o.shopId === shopId);
  }
  return [];
}

// The old shared v1 preview has no owner. Never read or import it into an account.
const eventName = 'cc-online-preview-v2';
const keyFor = (access: PreviewAccess) => eventName + ':' + access.role + ':' + access.userId;
let cachedKey = '';
let cachedValue: string | null = null;
let cachedData = initialPreview;

export function loadPreview(access: PreviewAccess | null): PreviewState {
  if (!access) return initialPreview;
  try {
    const key = keyFor(access);
    const value = window.sessionStorage.getItem(key);
    if (key !== cachedKey || value !== cachedValue) {
      const data: PreviewState | null = value ? JSON.parse(value) : null;
      cachedData = data && Array.isArray(data.shops) && Array.isArray(data.orders) ? data : initialPreview;
      cachedKey = key;
      cachedValue = value;
    }
    return cachedData;
  } catch {
    return initialPreview;
  }
}

export function subscribePreview(notify: () => void) {
  window.addEventListener(eventName, notify);
  return () => window.removeEventListener(eventName, notify);
}

export function storePreview(access: PreviewAccess, value: PreviewState) {
  window.sessionStorage.setItem(keyFor(access), JSON.stringify(value));
  window.dispatchEvent(new Event(eventName));
}
