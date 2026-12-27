'use client';

import { useReportWebVitals } from 'next/web-vitals';

// One sample per metric per navigation. Never send a visitor identifier,
// input text, URL, cookies, or element information with a measurement.
const sent = new Set<string>();
function report({ name, value }: { name: string; value: number }) {
  // Layout shift is unitless. Transport integer thousandths to preserve small shifts.
  const sample = name === 'CLS' ? value * 1000 : value;
  if (process.env.NODE_ENV !== 'production' || !['INP', 'LCP', 'CLS'].includes(name)
    || sent.has(name) || !Number.isFinite(value) || value < 0 || sample > 60000
    || navigator.doNotTrack === '1'
    || !/^\/(?:$|(?:ar|en)(?:\/?$|\/(?:men|women|kids|stores|products|locations|online-stores)(?:\/|$)))/.test(location.pathname)) return;
  sent.add(name);
  void fetch('/api/ui-timing', {
    method: 'POST', mode: 'same-origin', credentials: 'omit', referrerPolicy: 'origin',
    keepalive: true, cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CC-Metric': name,
      'X-CC-Time': String(Math.round(sample)), 'X-CC-Screen': innerWidth <= 600 ? 'mobile' : 'wide' },
  }).catch(() => {});
}

export function PublicVitals() {
  useReportWebVitals(report);
  return null;
}
