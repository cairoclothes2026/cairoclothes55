'use client';

import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { Area, Locale } from '@/lib/catalog';
import { AreaSelect } from './AreaSelect';
import './store-directory-area.css';

const phone = '(max-width: 600px)';
function subscribe(notify: () => void) {
  const media = window.matchMedia(phone);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

function mobileSlot() {
  return window.matchMedia(phone).matches ? document.getElementById('cc-store-area-slot') : null;
}

// Keep one accessible picker. On phones it occupies the same toolbar slot as on discovery.
export function StoreAreaSelect({ locale, areas, area }: { locale: Locale; areas: Area[]; area?: string }) {
  const slot = useSyncExternalStore(subscribe, mobileSlot, () => null);
  function choose(id: string) {
    const url = new URL(window.location.href);
    if (id === 'all') url.searchParams.delete('area');
    else url.searchParams.set('area', id);
    url.searchParams.delete('page');
    url.hash = '';
    window.location.assign(url);
  }

  const picker = <AreaSelect id="cc-directory-district" className={slot ? 'cc-area-search-mobile' : 'cc-store-area'}
    locale={locale} areas={areas} value={area || 'all'} onChange={choose} />;
  return slot ? createPortal(picker, slot) : picker;
}
