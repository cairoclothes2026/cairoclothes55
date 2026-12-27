// Offline only. The sole database is a new in-memory PGlite, never a connection URI.
// node supabase/tests/backfill-load.mjs ../cc-db [100000]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const count = Number(process.argv[3] ?? 100_000);
assert(Number.isSafeInteger(count) && count >= 10_000 && count <= 1_000_000, 'Use 10000 to 1000000 rows.');
const local = createRequire(resolve(process.argv[2] ?? '.', 'package.json'));
const { PGlite } = local('@electric-sql/pglite');
const db = new PGlite();
const first = async (sql, params) => (await db.query(sql, params)).rows[0];
const apply = async (size, injectFailure = false) => db.transaction(async tx => {
  await tx.exec("set local lock_timeout='250ms'; set local statement_timeout='10s'");
  const { affectedRows } = await tx.query(`
    with batch as (
      select id from pg_temp.sample_stock where currency is null order by id limit $1
    )
    update pg_temp.sample_stock as s set currency = 'EGP'
    from batch where s.id = batch.id and s.currency is null
  `, [size]);
  if (injectFailure) throw new Error('simulated interruption before commit');
  return affectedRows;
});
const remaining = async () => (await first('select count(*)::int as n from pg_temp.sample_stock where currency is null')).n;
const ms = n => Math.round(n * 100) / 100;

async function run() {
  await db.exec(`
    create temp table sample_stock (id int primary key, price int not null);
    insert into pg_temp.sample_stock select n, 500 + 10*(n%40) from generate_series(1,${count}) n;
    alter table pg_temp.sample_stock add column currency text;
    create index missing_currency on pg_temp.sample_stock (id) where currency is null;
    analyze pg_temp.sample_stock;
  `);
  assert.equal(await remaining(), count);
  await assert.rejects(apply(1000, true), /simulated interruption/);
  assert.equal(await remaining(), count);
  const started = performance.now(), before = process.resourceUsage();
  const writes = [], timings = [], reads = [];
  let size = 1000, pauses = 0, written = 0;
  // Deliberately inject pressure, then a full stop. Simulated load is independent
  // of machine speed, so CI exercises both paths. Slow real batches also throttle.
  for (let step = 0; ; step++) {
    const pressure = step === 1 ? 80 : step === 2 ? 95 : 25;
    if (pressure >= 90) {
      const pending = await remaining();
      assert.equal(pending, count - written);
      pauses++;
      // Another writer changes a pending row and creates a new, populated row.
      await db.query("update pg_temp.sample_stock set currency='GBP' where id=$1", [count]);
      await db.query("insert into pg_temp.sample_stock values ($1, 100, 'USD')", [count + 1]);
      await wait(50);
      assert.equal(await remaining(), pending - 1);
      continue;
    }
    if (pressure >= 75 || timings.at(-1) > 150) size = Math.max(500, Math.floor(size / 2));
    else if (step > 2) size = Math.min(5000, size + 500);
    const begin = performance.now();
    const changed = await apply(size);
    if (!changed) break;
    assert(changed <= size);
    timings.push(performance.now() - begin);
    writes.push(changed);
    written += changed;
    const readAt = performance.now();
    const probe = await first("select coalesce(currency, 'EGP') as currency from pg_temp.sample_stock where id=$1", [count]);
    assert.equal(probe.currency, pauses ? 'GBP' : 'EGP');
    reads.push(performance.now() - readAt);
    await wait(5); // Sleep after commit, without holding a transaction open.
  }
  assert.deepEqual(writes.slice(0, 2), [1000, 500]);
  assert.equal(pauses, 1);
  assert.equal(written, count - 1);
  assert.equal(await remaining(), 0);
  assert.equal(await apply(5000), 0);
  const invalid = await first(`
    select count(*)::int as n from pg_temp.sample_stock
    where currency is distinct from case when id=$1 then 'GBP' when id=$1+1 then 'USD' else 'EGP' end
       or price <> case when id=$1+1 then 100 else 500 + 10*(id%40) end
  `, [count]);
  assert.equal(invalid.n, 0);
  await db.exec('alter table pg_temp.sample_stock add constraint ready check (currency is not null) not valid');
  await db.exec('alter table pg_temp.sample_stock validate constraint ready');
  await db.exec('alter table pg_temp.sample_stock alter column currency set not null');
  const after = process.resourceUsage();
  const p95 = list => ms(list.sort((a, b) => a - b)[Math.ceil(.95 * list.length) - 1]);
  return {
    mode: 'PGlite in memory, single connection, interleaved reads, simulated pressure',
    rows: count, written, batches: writes.length, largestBatch: Math.max(...writes), pauses,
    rollbackVerified: true, replayWrites: 0, batchP95ms: p95(timings), readP95ms: p95(reads),
    elapsedMs: ms(performance.now() - started),
    processCpuMs: ms((after.userCPUTime + after.systemCPUTime - before.userCPUTime - before.systemCPUTime) / 1000),
    processFsOperations: process.platform === 'win32' ? null :
      { reads: after.fsRead - before.fsRead, writes: after.fsWrite - before.fsWrite },
  };
}

try {
  console.log(JSON.stringify(await run()));
} finally {
  await db.close();
}
