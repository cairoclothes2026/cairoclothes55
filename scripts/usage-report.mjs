// Offline. No provider allowance or billing period is inferred from a sample.
const workers = new Map([['cairo-clothes-web', 'web'], ['cairo-clothes-photo-jobs', 'photos']]);
const workerUnits = { requests: 'requests', errors: 'errors', subrequests: 'subrequests', cpuTimeP99: 'native' };
const sizes = ['bytes', 'MB', 'GB', 'MiB', 'GiB'];
const units = {
  accountRequests: ['requests'], traffic: sizes, dbStorage: sizes, storage: sizes, egress: sizes,
  dbConnections: ['connections'], dbQueries: ['queries'], authUsers: ['users'], queueOperations: ['operations'],
};
for (const worker of workers.values()) {
  for (const [key, unit] of Object.entries(workerUnits)) units[worker + '.' + key] = [unit];
}

const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const valid = value => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
function requireValid(condition) {
  if (!condition) throw Error('Invalid usage snapshot');
}

export function usageReport(snapshot) {
  requireValid(object(snapshot));
  const { rows = [], usage = {}, budgets = {}, accountRequests } = snapshot;
  requireValid(Array.isArray(rows) && object(usage) && object(budgets));
  // Only fixed metric labels and numeric aggregates may reach stdout.
  const readings = new Map(Object.entries(usage));
  function add(name, value, unit) {
    if (value == null) return;
    requireValid(!readings.has(name));
    readings.set(name, { value, unit });
  }
  add('accountRequests', accountRequests, 'requests');
  for (const row of rows) {
    const worker = workers.get(row?.dimensions?.scriptName);
    if (!worker) continue;
    for (const [key, unit] of Object.entries(workerUnits)) {
      const source = key === 'cpuTimeP99' ? row.quantiles : row.sum;
      add(worker + '.' + key, source?.[key], unit);
    }
  }

  const report = [];
  for (const name of new Set([...readings.keys(), ...Object.keys(budgets)])) {
    requireValid(Object.hasOwn(units, name));
    const reading = readings.get(name);
    const budget = budgets[name];
    if (readings.has(name)) {
      requireValid(object(reading) && valid(reading.value) && units[name].includes(reading.unit));
    }
    if (Object.hasOwn(budgets, name)) {
      requireValid(object(budget) && valid(budget.limit) && budget.limit > 0 && units[name].includes(budget.unit));
      requireValid(!reading || reading.unit === budget.unit);
    }
    const { warnAt = 80 } = budget ?? {};
    requireValid(valid(warnAt) && warnAt > 0 && warnAt <= 100);
    const metric = { name, unit: reading?.unit ?? budget.unit, value: reading?.value ?? null };
    if (!reading || !budget) {
      report.push({ ...metric, status: reading ? 'unbudgeted' : 'missing' });
      continue;
    }
    const percent = reading.value * 100 / budget.limit;
    requireValid(Number.isFinite(percent));
    const status = reading.value >= budget.limit ? 'limit' : percent >= warnAt ? 'warning' : 'ok';
    report.push({ ...metric, limit: budget.limit, warnAt, percent: Number(percent.toFixed(2)), status });
  }
  requireValid(report.length > 0);
  return { metrics: report, alerts: report.filter(m => ['limit', 'warning', 'missing'].includes(m.status)).map(m => m.name) };
}

if (import.meta.main) {
  try {
    let input = '';
    for await (const text of process.stdin.setEncoding('utf8')) {
      input += text;
      requireValid(input.length <= 1_048_576);
    }
    console.log(JSON.stringify(usageReport(JSON.parse(input.replace(/^\uFEFF/, ''))), null, 2));
  } catch {
    console.error('Invalid usage snapshot. Check docs/usage-report-AR.md.');
    process.exitCode = 1;
  }
}
