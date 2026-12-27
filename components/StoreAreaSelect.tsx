'use client';

import { Children, createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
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

// Native GET forms and location.assign keep the old document visible until the
// next response arrives. Keep feedback local to this listing, including its portal.
const StoreNavigation = createContext<{
  pending: boolean; selected?: string; start: (selected?: string) => void;
} | null>(null);

export function StoreListing({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [request, setRequest] = useState<{ selected?: string } | null>(null);
  const pending = request !== null;
  const start = (selected?: string) => setRequest({ selected });
  useEffect(() => {
    if (!request) return;
    // A cancelled navigation or a page restored from history must remain usable.
    const reset = () => setRequest(null);
    const timer = window.setTimeout(reset, 12000);
    window.addEventListener('pageshow', reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pageshow', reset);
    };
  }, [request]);

  return <StoreNavigation.Provider value={{ pending, selected: request?.selected, start }}>
    <div className="cc-store-listing" data-loading={pending || undefined}
      onSubmit={event => { if (!event.defaultPrevented) start(); }}
      onClick={event => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        if (event.target instanceof Element && event.target.closest('a.cc-directory-reset,a[rel="prev"],a[rel="next"]')) start();
      }}>
      <span className="cc-store-progress" role="status">{pending
        ? (locale === 'ar' ? 'جارٍ تحميل المحلات…' : 'Loading stores…') : ''}</span>
      {children}
    </div>
  </StoreNavigation.Provider>;
}

export function StoreTiles({ online = false, children }: { online?: boolean; children: ReactNode }) {
  const pending = useContext(StoreNavigation)?.pending ?? false;
  return <div className={online ? 'online-grid cc-store-tiles' : 'directory-grid cc-store-tiles'}
    aria-busy={pending} inert={pending}>
    {children}
    {pending && Children.count(children) === 0 &&
      [0, 1, 2].map(index => <span key={index} className="cc-empty-tile" aria-hidden="true" />)}
  </div>;
}

// Keep one accessible picker. On phones it occupies the same toolbar slot as on discovery.
export function StoreAreaSelect({ locale, areas, area }: { locale: Locale; areas: Area[]; area?: string }) {
  const slot = useSyncExternalStore(subscribe, mobileSlot, () => null);
  const navigation = useContext(StoreNavigation);
  function choose(id: string) {
    const url = new URL(window.location.href);
    if (id === 'all') url.searchParams.delete('area');
    else url.searchParams.set('area', id);
    url.searchParams.delete('page');
    url.hash = '';
    navigation?.start(id);
    window.location.assign(url);
  }

  const picker = <AreaSelect id="cc-directory-district" className={slot ? 'cc-area-search-mobile' : 'cc-store-area'}
    locale={locale} areas={areas} value={navigation?.selected ?? area ?? 'all'} onChange={choose} />;
  return slot ? createPortal(picker, slot) : picker;
}
