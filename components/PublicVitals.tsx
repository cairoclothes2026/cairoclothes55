'use client';

import { useReportWebVitals } from 'next/web-vitals';
import { publicBucket } from '@/ops/silk-19/public-route';

// One sample per metric per navigation. Never send a visitor identifier,
// input text, URL, cookies, or element information with a measurement.
const sent = new Set<string>();
// Keep the existing cap of two beacons per navigation. INP always has its
// own slot. Spend one in four visual samples on stability instead of LCP.
let visual: 'LCP' | 'CLS' | undefined;
function report({ name, value }: { name: string; value: number }) {
  const page = publicBucket(location.pathname);
  if (process.env.NODE_ENV !== 'production' || !['INP', 'LCP', 'CLS'].includes(name)
    || sent.has(name) || !Number.isFinite(value) || value < 0 || value > 60000
    || navigator.doNotTrack === '1' || !page) return;
  visual ??= Math.random() < 0.25 ? 'CLS' : 'LCP';
  if (name !== 'INP' && name !== visual) return;
  const measurement = Math.round(name === 'CLS' ? value * 1000 : value);
  if (measurement > 60000) return;
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  const transport: Record<string, string> = {};
  if (nav) {
    // Do not mix a later client-side route with the initial document timing.
    if (new URL(nav.name).pathname !== location.pathname) return;
    if (nav.responseStart > 0 && nav.responseEnd >= nav.responseStart && nav.responseEnd <= 60000) {
      transport['X-CC-First'] = String(Math.round(nav.responseStart));
      transport['X-CC-End'] = String(Math.round(nav.responseEnd));
    }
  }
  sent.add(name);
  void fetch('/api/ui-timing', {
    method: 'POST', mode: 'same-origin', credentials: 'omit', referrerPolicy: 'no-referrer',
    keepalive: true, cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CC-Metric': name, 'X-CC-Page': page, ...transport,
      'X-CC-Time': String(measurement), 'X-CC-Screen': innerWidth <= 600 ? 'mobile' : 'wide' },
  }).catch(() => {});
}

export function PublicVitals() {
  useReportWebVitals(report);
  return null;
}
