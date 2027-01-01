import type { CheckResult } from './health-check';

export type HealthSnapshot = { time: number; results: CheckResult[] };
export type PhotoAlert = { productId: string; failedAt: string; cleanup?: boolean };
export type PhotoSnapshot = {
  time: number;
  complete: boolean;
  events: { time: number; cleanup: boolean }[];
};

const cairo = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo' });

// Replayed KV pages may overlap. Keep cleanup and processing separate because
// only processing failures can be submitted for a recheck.
export function mergeAlerts(previous: PhotoAlert[], page: PhotoAlert[]) {
  const entries = new Map<string, PhotoAlert>();
  for (const item of [...previous, ...page]) {
    const key = (item.cleanup ? 'cleanup:' : 'processing:') + item.productId;
    const earlier = entries.get(key);
    if (!earlier || Date.parse(item.failedAt) > Date.parse(earlier.failedAt)) entries.set(key, item);
  }
  return Array.from(entries.values()).sort((a, b) => Date.parse(b.failedAt) - Date.parse(a.failedAt));
}

export function photoSnapshot(alerts: PhotoAlert[], time: number, complete: boolean): PhotoSnapshot {
  return { time, complete, events: alerts.map(item => ({time: Date.parse(item.failedAt), cleanup: !!item.cleanup})) };
}

export function waitingADay(createdAt: string, time: number) {
  return time - Date.parse(createdAt) >= 86_400_000;
}

export type DailyInputs = {
  time: number;
  submitted: string[];
  total: number;
  photos: PhotoSnapshot | null | undefined;
  health: HealthSnapshot | null;
};

type DailyAction = 'health' | 'retry' | 'delayed' | 'cleanup' | 'photos' | 'more' | 'pending' | 'check' | 'slow';

export function dailySummary({ time, submitted, total, photos, health }: DailyInputs) {
  const day = cairo.format(time);
  const overdue = submitted.filter(date => waitingADay(date, time)).length;
  const stale = !!photos && cairo.format(photos.time) !== day;
  const events = stale ? undefined : photos?.events.filter(event => Number.isFinite(event.time) && cairo.format(event.time) === day);
  const checks = health && cairo.format(health.time) === day ? health.results : [];
  const passed = checks.filter(r => r.state === 'ok').length;
  const actions: DailyAction[] = [];
  if (checks.some(r => r.state === 'failed' || r.state === 'empty')) actions.push('health');
  if (photos === null || stale) actions.push('retry');
  if (overdue) actions.push('delayed');
  if (events?.some(e => e.cleanup)) actions.push('cleanup');
  if (events?.some(e => !e.cleanup)) actions.push('photos');
  if (photos && !stale && !photos.complete) actions.push('more');
  if (total && !overdue) actions.push('pending');
  if (!checks.length) actions.push('check');
  if (checks.some(r => r.state === 'slow') && !actions.includes('health')) actions.push('slow');
  return { overdue, today: events?.length, passed, checks: checks.length, actions: actions.slice(0, 3) };
}
