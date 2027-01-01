import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { usageReport } from '../scripts/usage-report.mjs';

const budgets = { accountRequests: { limit: 10, unit: 'requests', warnAt: 70 }, storage: { limit: 2, unit: 'GB' } };

test('worker totals and latency do not imply an account quota or reveal raw script names', () => {
  const row = { dimensions: { scriptName: 'cairo-clothes-web' }, sum: { requests: 15, errors: 0 }, quantiles: { cpuTimeP99: 0.35 } };
  const report = usageReport({ rows: [row, { dimensions: { scriptName: 'private-name' }, sum: { requests: 3 } }], secret: 'private' });
  assert.deepEqual(report.metrics.map(m => [m.name, m.value, m.status]), [
    ['web.requests', 15, 'unbudgeted'], ['web.errors', 0, 'unbudgeted'], ['web.cpuTimeP99', 0.35, 'unbudgeted'],
  ]);
  assert.doesNotMatch(JSON.stringify(report), /private|cairo-clothes/);
  assert.throws(() => usageReport({ rows: [row, row] }));
});

test('local budgets distinguish missing, zero, warning and reached limits without extrapolating', () => {
  const report = usageReport({ accountRequests: 7, budgets });
  assert.deepEqual(report.alerts, ['accountRequests', 'storage']);
  assert.deepEqual(report.metrics.map(m => m.status), ['warning', 'missing']);
  const second = usageReport({ accountRequests: 0, usage: { storage: { value: 2, unit: 'GB' } }, budgets });
  assert.deepEqual(second.alerts, ['storage']);
  assert.deepEqual(second.metrics.map(m => m.status), ['limit', 'ok']);
  assert.equal(usageReport({ usage: { storage: { value: 1.6, unit: 'GB' } }, budgets }).metrics[0].status, 'warning');
});

test('invalid thresholds, usage or mismatched units fail without printing inputs', () => {
  for (const bad of [null, {}, {accountRequests: -1}, {accountRequests: 'secret'}, {budgets: {private: {}}},
    {usage: {storage: {value: 2, unit: 'GiB'}}, budgets}, {budgets: {storage: {limit: 0, unit: 'GB'}}},
    {budgets: {storage: {limit: 1, unit: 'GB', warnAt: 120}}}]) {
    assert.throws(() => usageReport(bad), /^Error: Invalid usage snapshot$/);
  }
  const cli = fileURLToPath(new URL('../scripts/usage-report.mjs', import.meta.url));
  const run = input => spawnSync(process.execPath, [cli], { input, encoding: 'utf8' });
  const invalid = run('{"private-key"');
  assert.equal(invalid.status, 1);
  assert.doesNotMatch(invalid.stderr + invalid.stdout, /private-key/);
  const valid = run(JSON.stringify({accountRequests: 10, budgets}));
  assert.equal(valid.status, 0);
  assert.equal(JSON.parse(valid.stdout).metrics[0].status, 'limit');
});
