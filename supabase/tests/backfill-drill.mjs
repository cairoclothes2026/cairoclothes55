// Run only in the in-memory PGlite suite. All writes target a session-local fixture.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

export async function exerciseBackfill(db) {
  const bounded = work => db.transaction(async tx => {
    await tx.exec("set local lock_timeout = '250ms'; set local statement_timeout = '3s'");
    return work(tx);
  });
  const missing = async () => (await db.query(`
    select id from pg_temp.sample_items where currency is null order by id limit 3
  `)).rows.map(row => row.id);
  const fill = ids => bounded(async tx => (await tx.query(`
    update pg_temp.sample_items set currency = 'EGP'
    where id = any($1::int[]) and currency is null returning id
  `, [ids])).rows.length);

  // Re-select on resume. Neither an interrupted run nor a stale list of IDs
  // should leave a gap or overwrite a value supplied by a newer writer.
  async function run(shouldPause) {
    const batches = [];
    while (!shouldPause()) {
      const ids = await missing();
      if (!ids.length) break;
      batches.push(await fill(ids));
      await wait(50); // transaction already committed
    }
    return batches;
  }

  async function protectNewWrites() {
    if ((await missing()).length) throw new Error('Backfill incomplete');
    await bounded(tx => tx.exec(`
      alter table pg_temp.sample_items add constraint currency_present
      check (currency is not null) not valid
    `));
  }

  const initialTimeout = (await db.query('show lock_timeout')).rows;
  await db.exec(`
    create temp table sample_items (id int primary key);
    insert into pg_temp.sample_items select generate_series(1, 12);
  `);
  await bounded(tx => tx.exec('alter table pg_temp.sample_items add column currency text'));
  assert.deepEqual(await missing(), [1, 2, 3]);

  // New writes supply currency, while legacy rows still have a read fallback.
  await db.exec(`
    insert into pg_temp.sample_items values (13, 'USD');
    update pg_temp.sample_items set currency = 'EUR' where id = 4;
  `);
  const read = () => db.query(`
    select id, coalesce(currency, 'EGP') as display_currency from pg_temp.sample_items order by id
  `).then(r => r.rows);
  assert.equal((await read())[0].display_currency, 'EGP');
  let passes = 0;
  assert.deepEqual(await run(() => passes++ === 1), [3]);
  await assert.rejects(protectNewWrites(), /Backfill incomplete/);

  // PGlite has one connection. Interleave a write between selection and use
  // to simulate the ordering deterministically, not a contention benchmark.
  const stale = await missing();
  assert.deepEqual(stale, [5, 6, 7]);
  await db.exec("update pg_temp.sample_items set currency = 'GBP' where id = 6");
  const expected = await read();
  assert.equal(await fill(stale), 2);
  assert.equal(await fill(stale), 0);
  assert.deepEqual(await run(() => false), [3, 2]);
  assert.deepEqual(await run(() => false), []);
  assert.deepEqual(await missing(), []);
  assert.deepEqual(await read(), expected);

  await protectNewWrites();
  await assert.rejects(db.exec('insert into pg_temp.sample_items values (14, null)'), {code: '23514'});
  await bounded(tx => tx.exec('alter table pg_temp.sample_items validate constraint currency_present'));
  await bounded(tx => tx.exec(`
    alter table pg_temp.sample_items alter column currency set not null;
    alter table pg_temp.sample_items drop constraint currency_present;
  `));
  await assert.rejects(db.exec('insert into pg_temp.sample_items values (14, null)'), {code: '23502'});
  assert.deepEqual((await db.query('show lock_timeout')).rows, initialTimeout);
  await db.exec('drop table pg_temp.sample_items');
}
