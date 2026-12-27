// Synthetic in-memory DDL and benchmarks. No clients, files or production URLs.
import assert from 'node:assert/strict';

export async function catalogPlans(db, steps, size = 500) {
  const one = async (sql,args) => (await db.query(sql,args)).rows[0];
  assert(Number.isInteger(size) && size >= 100 && size <= 1500);
  await db.exec(`
    insert into public.areas(id,name_ar,name_en) values ('bench','الحي','District');
    insert into public.stores(id,slug,name_ar,name_en,area_id,address_ar,address_en,status)
      select gen_random_uuid(),'bench-'||n,'فرع','Bench '||n,'bench','القاهرة','Cairo','active'
      from generate_series(1,${size}) n;
    insert into storage.objects(bucket_id,name)
      select 'product-images',id::text||'/sample.webp' from public.stores;
    insert into public.products(store_id,name_ar,name_en,category,price_egp,sizes,images,colors,piece_type,available)
      select s.id, 'جَاكِيت '||n,'Grey Jacket '||n||case when slug='bench-1' and n=1 then ' uniquemark' else '' end,
        'men',500,array['L'],array['https://fixture.supabase.co/storage/v1/object/public/product-images/'||s.id::text||'/sample.webp'],
        array['Grey'],'Jacket',true from public.stores s cross join generate_series(1,10) n;
    create temp table bump_log(target text);
    create function pg_temp.note_bump() returns trigger language plpgsql AS $$
      begin insert into pg_temp.bump_log values(tg_table_name);return null;end $$;
    create trigger measure_global after update on catalog_cache.revision for each row execute function pg_temp.note_bump();
    create trigger measure_directory after update on catalog_cache.directory_epoch for each row execute function pg_temp.note_bump();
  `);
  async function explain(sql) {
    const [plan] = (await one('explain (analyze, buffers, format json) ' + sql))['QUERY PLAN'];
    const indexes = [];
    const visit = p => {
      if (p['Index Name']) indexes.push(p['Index Name']);
      p.Plans?.forEach(visit);
    };
    visit(plan.Plan);
    return { indexes, ms:plan['Execution Time'], hits:plan.Plan['Shared Hit Blocks'] };
  }
  const load = async (query, after=null) => {
    const filters = JSON.stringify({query, skipTotal:true});
    return (await one('select public.cc_discovery_page($1::jsonb,$2::jsonb) result',[filters,after&&JSON.stringify(after)])).result;
  };
  async function measure(upgraded) {
    await db.exec('analyze public.products; analyze public.stores; begin');
    try {
      const images = await explain(upgraded ?
        "select 1 from public.products p where merchant_limits.image_names(p.images) @> array['absent.webp'] limit 1" :
        "select 1 from public.products p, lateral unnest(images) u where right(split_part(split_part(u,'?',1),'#',1),length('/product-images/absent.webp'))='/product-images/absent.webp' limit 1");
      const probe = upgraded && await explain("select id from public.products where active and cc_terms like '%uniquemark%'");
      await db.exec('set local role anon');
      const start = performance.now();
      const wide = await load('جاكيت رمادي');
      const wideMs = Math.round(performance.now()-start);
      assert.equal(wide.total, size*10);
      const next = await load('جاكيت رمادي',wide.cursor);
      assert.equal(next.total,upgraded?null:size*10);
      const selectiveStart = performance.now();
      assert.equal((await load('uniquemark')).total,1);
      const selectiveMs = Math.round(performance.now()-selectiveStart);
      await db.exec('reset role');
      const { id } = await one("select id from public.stores where slug='bench-1'");
      const bumps = async sql => {
        await db.exec('truncate pg_temp.bump_log');
        await db.query(sql,[id]);
        return (await one("select count(*) filter(where target='revision')::int as global,count(*) filter(where target='directory_epoch')::int as directory from pg_temp.bump_log"));
      };
      const prices = await bumps('update public.products set price_egp=510 where store_id=$1');
      const hide = await bumps('update public.products set active=false where store_id=$1');
      if (upgraded) {
        assert.deepEqual(prices,{global:1,directory:0});
        assert.deepEqual(hide,{global:1,directory:1});
        assert.deepEqual(await bumps('update public.products set price_egp=520 where store_id=$1'),{global:0,directory:0});
        assert.equal((await one("select public.self_deletion_image_unused($1,'{}') as ok",[id+'/sample.webp'])).ok,false);
        await db.exec("update public.stores set name_en='Emerald' where slug='bench-2'; set local role anon");
        assert.equal((await load('Emerald رمادي')).total,10);
        assert.equal((await load('uniquemark')).total,0);
      }
      console.log(JSON.stringify({upgraded,products:size*10,images,ownerProbe:probe,anonWideMs:wideMs,anonSelectiveMs:selectiveMs,prices,hide}));
      return [...wide.rows,...next.rows].map(row=>row.id);
    } finally { await db.exec('rollback'); }
  }
  const before = await measure(false);
  for (const {sql} of steps) await db.exec(sql);
  assert.deepEqual(await measure(true),before);
  console.log('PASS same two pages and statement counts');
}
