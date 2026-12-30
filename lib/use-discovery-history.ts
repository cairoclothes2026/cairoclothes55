'use client';

import { useEffect, useEffectEvent, useRef } from 'react';
import { DISPLAY_BATCH, parseReturnState, type PageBookmark, type ReturnState } from './discovery-state';

type HistoryOptions = {
  ready: boolean;
  loading: boolean;
  filters: Omit<ReturnState, 'offset'>;
  nearby: boolean;
  pieces: { id: string }[];
  bookmarks?: PageBookmark[];
  resume?: PageBookmark;
  restoring: number | null;
  apply: (saved: ReturnState) => void;
  finish: (limit: number) => void;
};

// Save just the visible page cursor and anchor, never visitor coordinates or
// catalog data. Browser Back can reopen a bounded window without a new credit.
export function useDiscoveryHistory(options: HistoryOptions) {
  const { ready, loading, filters, nearby, pieces, bookmarks, resume, restoring, apply, finish } = options;
  const returnOffset = useRef<number | null>(null);
  const returnAnchor = useRef<string | null>(null);
  const remember = useEffectEvent(() => {
    if (!ready || nearby || returnOffset.current !== null) return;
    const card = [...document.querySelectorAll<HTMLElement>('.cc-grid [data-piece]')]
      .find(node => node.getBoundingClientRect().bottom > 0);
    const position = pieces.findIndex(p => p.id === card?.dataset.piece);
    const mark = bookmarks?.findLast(item => item.start <= position) ?? resume;
    const ccDiscovery = {
      ...filters, bookmark: mark, anchor: card?.dataset.piece,
      limit: Math.min(filters.limit, DISPLAY_BATCH * 2),
      offset: card?.getBoundingClientRect().top ?? window.scrollY,
    };
    try { history.replaceState({ ...history.state, ccDiscovery }, ''); } catch { /* private navigation */ }
  });
  useEffect(() => {
    const save = () => remember();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, []);

  const didRestore = useRef(false);
  const restore = useEffectEvent(() => {
    if (didRestore.current) return;
    didRestore.current = true;
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type !== 'back_forward') return;
    const saved = parseReturnState(history.state?.ccDiscovery, filters.account);
    if (!saved) return;
    apply(saved);
    returnAnchor.current = saved.anchor ?? null;
    returnOffset.current = saved.offset;
  });
  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => restore());
    return () => cancelAnimationFrame(frame);
  }, [ready]);
  const scroll = useEffectEvent((limit: number) => {
    finish(limit);
    const card = returnAnchor.current && document.querySelector<HTMLElement>('[data-piece="' + returnAnchor.current + '"]');
    const offset = returnOffset.current ?? 0;
    const top = card ? window.scrollY + card.getBoundingClientRect().top - offset : returnAnchor.current ? 0 : offset;
    window.scrollTo({ top, behavior: 'instant' });
    returnAnchor.current = null;
    returnOffset.current = null;
  });
  useEffect(() => {
    if (restoring === null || loading) return;
    const frame = requestAnimationFrame(() => {
      if (returnOffset.current !== null) scroll(restoring);
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, restoring]);

  // A submitted search or clear action always takes precedence over a
  // still-loading browser Back window, including its scheduled scroll.
  return function cancelRestore() {
    didRestore.current = true;
    returnOffset.current = null;
    returnAnchor.current = null;
  };
}
