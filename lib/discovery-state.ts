import type { Product } from './catalog';
import type { Attributes } from './garment-attributes';

export const MAX_COMPARE = 3;
export const COMPARE_KEY = 'cc-compare-v1';
export const DISPLAY_BATCH = 20;
export const MAX_PRICE = 10000;

export function normalizeDigits(value: string) {
  // Arabic-Indic and Eastern Arabic-Indic digits both begin at a multiple of 16.
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16));
}

// Keep the home budget as ungrouped whole pounds for the slider, search and
// navigation state. Place the caret relative to the digits on its right.
export function editBudget(value: string, selection: number | null, inputType: string) {
  const typed = normalizeDigits(value).replace(/٬/g, ',');
  if (inputType === 'insertFromPaste' && !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(typed)) return null;
  const digits = typed.replace(/,/g, '');
  if (!/^\d*$/.test(digits)) return null;
  const raw = digits === '' ? '' : String(Math.min(MAX_PRICE, Number(digits)));
  const display = raw.replace(/\B(?=(\d{3})+$)/g, ',');
  let tail = typed.slice(selection ?? typed.length).replace(/,/g, '').length;
  let caret = display.length;
  while (caret && tail) if (display[--caret] !== ',') tail--;
  if (display[caret - 1] === ',' && inputType === 'deleteContentBackward') caret--;
  return { raw, display, caret };
}

export function normalize(value: string) {
  return normalizeDigits(value).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
}

export function isProductKey(id: unknown): id is string {
  return typeof id === 'string' && /^(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|product-\d{1,6}|p\d{1,6})$/i.test(id);
}

export function comparisonIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isProductKey))].slice(0, MAX_COMPARE);
}

export function toggleId(selected: string[], id: string) {
  if (selected.includes(id)) return selected.filter(key => key !== id);
  return selected.length < MAX_COMPARE ? [...selected, id] : selected;
}

export type PriceOrder = 'featured' | 'ascending' | 'descending';

export function isPriceOrder(value: unknown): value is PriceOrder {
  return value === 'featured' || value === 'ascending' || value === 'descending';
}

export type PageBookmark = { key: string; after: (string | number)[]; start: number };
export type ReturnState = {
  bookmark?: PageBookmark;
  anchor?: string;
  order?: PriceOrder;
  account: string | null;
  category: Product['category'] | null;
  price: string;
  size: string;
  attributes: Attributes;
  available: boolean;
  limit: number;
  offset: number;
  term: string;
  searchRequestId?: string;
};

// Navigation only. The term has already been submitted. Never restore coordinates or credentials.
export function parseReturnState(raw: unknown, account: string | null): ReturnState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as ReturnState;
  if ((s.order !== undefined && !isPriceOrder(s.order)) || s.account !== account || ![null, 'women', 'men', 'kids'].includes(s.category) ||
    typeof s.price !== 'string' || !/^\d{0,5}$/.test(s.price) || Number(s.price) > MAX_PRICE ||
    typeof s.term !== 'string' || Array.from(normalize(s.term)).length > 500 || typeof s.available !== 'boolean' ||
    typeof s.size !== 'string' || s.size.length > 64 || !Number.isSafeInteger(s.limit) ||
    s.limit < 1 || s.limit > 2000 || !Number.isFinite(s.offset) || !s.attributes) return null;
  const { color, fabric, pattern, piece_type } = s.attributes;
  if (![color, fabric, pattern, piece_type].every(v => typeof v === 'string' && v.length <= 100)) return null;
  const result = { ...s, limit: Math.min(s.limit, DISPLAY_BATCH * 2), attributes: { color, fabric, pattern, piece_type } };
  const b = s.bookmark;
  if (b && (typeof b.key !== 'string' || b.key.length > 4096 || !Number.isSafeInteger(b.start) ||
      b.start < 0 || !Array.isArray(b.after) || b.after.length !== 6 ||
      !b.after.slice(0,3).every(Number.isSafeInteger) ||
      !b.after.slice(3,5).every(v => /^-?\d{1,22}(\.\d{1,12})?$/.test(String(v))) ||
      !isProductKey(b.after[5]))) return null;
  if (!isProductKey(s.anchor)) delete result.anchor;
  if (!account || !s.term || typeof s.searchRequestId !== 'string' ||
    !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(s.searchRequestId)) {
    delete result.searchRequestId;
  }
  return result;
}
