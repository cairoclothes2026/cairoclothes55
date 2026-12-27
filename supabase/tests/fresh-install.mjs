// Only PGlite in memory. Simulated storage includes real local image bytes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { freshPlan } from '../../scripts/fresh-install.mjs';
import { emptyProject } from './empty-project.mjs';

const local = createRequire(resolve(process.argv[2] ?? '.', 'package.json'));
const { PGlite } = local('@electric-sql/pglite');
const { pgcrypto } = local('@electric-sql/pglite/contrib/pgcrypto');
const { pg_trgm } = local('@electric-sql/pglite/contrib/pg_trgm');
const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
const origin = 'https://fixture.supabase.co';
const plan = await freshPlan(origin);
const prefix = origin + '/storage/v1/object/public/product-images/';
let step;
async function demo() {
  const sql = await readFile(new URL('../seed/demo.sql',import.meta.url),'utf8');
  const bytes = await readFile(new URL('../../public/soft-shorts.webp',import.meta.url));
  await db.exec('create temp table demo_object_bytes(name text primary key, payload bytea not null)');
  for (const [,name] of sql.matchAll(/product-images\/([a-f0-9-]+\/[a-f0-9-]+\.webp)/g)) {
    await db.query("insert into storage.objects(bucket_id,name) values('product-images',$1)", [name]);
    await db.query('insert into pg_temp.demo_object_bytes values ($1,$2)', [name,bytes]);
  }
  await db.exec(sql);
  const samples = await db.query(`select data.payload from public.products p join storage.objects o
    on o.bucket_id='product-images' and p.images[1]=$1||o.name
    join pg_temp.demo_object_bytes data on data.name=o.name`,[prefix]);
  assert.equal(samples.rows.length,6);
  for (const row of samples.rows) assert(Buffer.from(row.payload).equals(bytes));
  assert.equal(bytes.subarray(8,12).toString(),'WEBP');
}

try {
  await emptyProject(db);
  await assert.rejects(freshPlan('https://example.test/'));
  for (const {file,sql} of plan) {
    step = file;
    if (file.startsWith('migrations/20261228000100_') && process.argv.includes('--plans')) {
      const { catalogPlans } = await import('./catalog-plans.mjs');
      await catalogPlans(db, plan.slice(plan.findIndex(s=>s.file===file)));
      break;
    }
    await db.exec(sql);
  }
  step = 'preflight on installed project';
  await assert.rejects(db.exec(plan[0].sql), /Expected an empty project/);
  step = 'demo';
  await demo();
  await db.exec(plan.at(-1).sql);
  console.log('PASS clean plan and demo objects', plan.length - 3, 'migrations, anonymous revisions, no baseline replay');
} catch (error) {
  console.error(step,error.code,error.message,error.position,error.where?.slice(0,380));
  process.exitCode=1;
} finally { await db.close(); }
