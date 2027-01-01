import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailySummary, mergeAlerts, photoSnapshot, waitingADay } from '../lib/admin-daily.ts';

const time = Date.parse('2027-01-01T22:03:00Z'); // 00:03 on 2 January in Cairo
const item = { productId: 'private-id', failedAt: '2027-01-01T22:01:00Z' };
const base = { time, submitted: [], total: 0, photos: undefined, health: null };

test('overlapping photo pages keep the latest per job type and remove identifiers from the daily snapshot', () => {
  const old = { ...item, failedAt: '2027-01-01T21:59:59Z' };
  const alerts = mergeAlerts([old, item], [old, { ...item, cleanup: true }, { ...old, productId: 'another-id' }]);
  assert.equal(alerts.length, 3);
  const photos = photoSnapshot(alerts, time, false);
  assert.doesNotMatch(JSON.stringify(photos), /private-id|another-id/);
  const report = dailySummary({ ...base, photos });
  assert.equal(report.today, 2);
  assert.deepEqual(report.actions, ['cleanup', 'photos', 'more']);
});

test('the delay threshold is elapsed time, while daily checks and alerts follow Cairo midnight', () => {
  assert.equal(waitingADay('2026-12-31T22:03:00Z', time), true);
  assert.equal(waitingADay('2026-12-31T22:03:01Z', time), false);
  assert.equal(waitingADay('invalid', time), false);
  const health = {time: time - 240000, results: [{id: 'home', state: 'ok', ms: 54}]};
  const report = dailySummary({...base, submitted: ['2026-12-31T22:03:00Z'], total: 200, health});
  assert.equal(report.overdue, 1);
  assert.equal(report.today, undefined);
  assert.equal(report.checks, 0);
  assert.deepEqual(report.actions, ['delayed', 'check']);
  const stale = dailySummary({...base, photos: photoSnapshot([], health.time, true)});
  assert.equal(stale.today, undefined);
  assert.deepEqual(stale.actions, ['retry', 'check']);
});

test('daily priorities are bounded, preserve unavailable states and do not invent completed work', () => {
  const health = {time, results: ['ok', 'failed', 'empty', 'slow'].map(state => ({state}))};
  const summary = dailySummary({ ...base, photos: null, health, total: 1, submitted: ['2026-12-30T00:00:00Z'] });
  assert.equal(summary.passed, 1);
  assert.equal(summary.checks, 4);
  assert.equal(summary.today, undefined);
  assert.deepEqual(summary.actions, ['health', 'retry', 'delayed']);
  const clear = dailySummary({ ...base, photos: photoSnapshot([], time, true), health: {time, results: [{state: 'ok'}]} });
  assert.equal(clear.today, 0);
  assert.deepEqual(clear.actions, []);
});
