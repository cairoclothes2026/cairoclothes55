// Offline only. Run with Node from the site root. Pass an optional directory
// containing node_modules/@electric-sql/pglite (tested with 0.6.3).
// No connection URI, Supabase service, real users, or stored files are used.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { emptyProject } from './empty-project.mjs';

const local = createRequire(resolve(process.argv[2] ?? '.', 'package.json'));
const { PGlite } = local('@electric-sql/pglite');
const { pgcrypto } = local('@electric-sql/pglite/contrib/pgcrypto');
const migrations = new URL('../migrations/', import.meta.url);
const { pg_trgm } = local('@electric-sql/pglite/contrib/pg_trgm');
const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
const checks = [];
let step = 'bootstrap';

const actorId = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const storeId = i => '10000000-0000-4000-8000-' + String(i).padStart(12, '0');
const sessionId = i => '20000000-0000-4000-8000-' + String(i).padStart(12, '0');
const photoPrefix = 'https://njngevsrmxecrpwfhzdx.supabase.co/storage/v1/object/public/product-images/';

async function bootstrap() {
  await emptyProject(db);
  const files = (await readdir(migrations)).filter(f => /^\d{4}_.*\.sql$/.test(f) && Number(f.slice(0, 4)) <= 38).sort();
  assert.ok(files.at(-1).startsWith('0038_'));
  for (const name of files) {
    step = name;
    await db.exec(await readFile(new URL(name, migrations), 'utf8'));
  }
  return files.length;
}

async function seed() {
  step = 'fixtures';
  await db.exec("insert into public.areas(id,name_ar,name_en) values ('test-zone','منطقة','Zone')");
  for (const i of [1, 2, 3, 4]) {
    await query('insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3)', [
      actorId(i), 'user' + i + '@example.invalid',
      JSON.stringify({ account_type: i <= 2 ? 'merchant' : 'customer', full_name: 'Sample ' + i }),
    ]);
    await query("insert into auth.sessions values ($1,$2,now(),now()+interval '1 day')", [sessionId(i), actorId(i)]);
    if (i > 2) continue;
    await query("insert into public.stores(id,owner_id,slug,name_ar,name_en,area_id,address_ar,address_en,status) " +
      "values ($1,$2,$3,'محل','Store','test-zone','القاهرة','Cairo','active')", [storeId(i), actorId(i), 'sample-' + i]);
    await query("insert into storage.objects(bucket_id,name,owner_id) values ('product-images',$1,$2)", [storeId(i) + '/sample.webp', actorId(i)]);
    await query("insert into storage.objects(bucket_id,name,owner_id) values ('product-images',$1,$2)", [storeId(i) + '/unused.webp', actorId(i)]);
    for (const active of [true, false]) {
      await query("insert into public.products(store_id,name_ar,name_en,category,price_egp,images,active) " +
        "values ($1,'قميص','Shirt','men',199,array[$2::text],$3)", [storeId(i), photoPrefix + storeId(i) + '/sample.webp', active]);
    }
  }
  await query("update public.profiles set role='admin' where id=$1", [actorId(4)]);
  await db.exec(`
    insert into public.coupons(store_id,product_id,title_ar,title_en,code,discount_percent)
      select store_id,id,'عينة','Sample',id::text,12 from public.products where active;
    insert into public.favorites(profile_id,product_id)
      select '00000000-0000-4000-8000-000000000003',id from public.products where active;
    insert into public.wardrobe_items(owner_id,piece_type,color)
      values ('00000000-0000-4000-8000-000000000003','Jacket','Green');
    insert into public.product_views(product_id) select id from public.products where active;
  `);
}

// Each role runs under a fresh transaction with a new session and rollback.
// A statement that is expected to fail must produce the exact SQLSTATE.
async function testRole(label, i, aal, exercise, session = i) {
  step = label;
  await db.exec('begin');
  try {
    await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true),set_config('sample.aal',$3,true)",
      [i ? actorId(i) : '', session ? sessionId(session) : '', aal]);
    await db.exec(i ? 'set local role authenticated' : 'set local role anon');
    async function expect(name, sql, params, expected) {
      step = label + ' — ' + name;
      await db.exec('savepoint inspect');
      let actual;
      try {
        actual = await query(sql, params);
      } catch (error) {
        if (typeof expected !== 'string') throw error;
        actual = error.code;
      }
      await db.exec('rollback to inspect; release inspect');
      assert.deepEqual(actual, expected, step);
      checks.push(step);
    }
    await expect('RLS is active', "select row_security_active('public.products') and row_security_active('storage.objects') as ok", [], [{ ok: true }]);
    await exercise(expect);
  } finally {
    await db.exec('rollback');
  }
}

async function exercise() {
  const publicItems = "select count(*)::int as n from public.products where active";
  const nonpublicItems = 'select store_id as store from public.products where not active order by 1';
  const summary = 'select jsonb_array_length(public.admin_store_summaries()) as n';
  const complaints = 'select count(*)::int as n from public.list_complaints(0)';
  const findStores = "select (public.list_admin_store_applications('approved',$1,1)->>'total')::int as n";
  const findPeople = "select (public.list_shopper_accounts('registered',$1,1)->>'total')::int as n";
  const searchConfig = 'update public.catalog_search_settings set weekly_limit=false returning id';
  const objectInsert = "insert into storage.objects(bucket_id,name) values ('product-images',$1)";
  const objectRead = 'select name from storage.objects where name=$1';
  const productInsert = "insert into public.products(store_id,name_ar,name_en,category,price_egp,images) " +
    "values ($1,'عينة','New sample','women',299,array[$2::text]) returning store_id as store";
  const n = count => [{ n: count }];
  await testRole('visitor', 0, '', async expect => {
    await expect('reads published products', publicItems, [], n(2));
    await expect('cannot read inactive listings', nonpublicItems, [], []);
    await expect('no owner IDs', 'select owner_id from public.stores', [], '42501');
    await expect('no private favorites', 'select profile_id from public.favorites', [], '42501');
    await expect('cannot add a listing', productInsert, [storeId(1),photoPrefix+storeId(1)+'/sample.webp'], '42501');
    await expect('cannot change prices', 'update public.products set price_egp=17', [], '42501');
    await expect('cannot remove products', 'delete from public.products', [], '42501');
    await expect('cannot upload images', objectInsert, [storeId(1)+'/new.webp'], '42501');
    await expect('cannot enumerate storage metadata', 'select name from storage.objects', [], []);
    await expect('no admin data', summary, [], '42501');
    await expect('no complaints data', complaints, [], '42501');
    await expect('no store applications', findStores, [''], '42501');
    await expect('no shopper accounts', findPeople, [''], '42501');
    await expect('no settings write', searchConfig, [], '42501');
  });
  for (const i of [1, 2, 3]) {
    const owner = i <= 2;
    const own = owner ? [{ store: storeId(i) }] : [];
    const other = storeId(i === 1 ? 2 : 1);
    await testRole(['','owner A','owner B','shopper'][i], i, i === 3 ? 'aal2' : 'aal1', async expect => {
      await expect('session is eligible', 'select public.legal_session_has_access() as eligible', [], [{eligible:true}]);
      await expect('own profile only', 'select id from public.profiles', [], [{ id: actorId(i) }]);
      await expect('no role changes', 'update public.profiles set role=$1', ['customer'], '42501');
      await expect('published catalog', publicItems, [], n(2));
      await expect('inactive listings scoped to memberships', nonpublicItems, [], own);
      await expect('member IDs scoped', 'select store_id as store from public.store_members', [], own);
      await expect('private favorites scoped', 'select count(*)::int as n from public.favorites', [], n(owner ? 0 : 2));
      await expect('private wardrobe scoped', 'select count(*)::int as n from public.wardrobe_items', [], n(owner ? 0 : 1));
      await expect('only own store profile changes', "update public.stores set description_en='Example' returning id as store", [], own);
      await expect('only own price changes', 'update public.products set price_egp=21 where active returning store_id as store', [], own);
      await expect('only own coupons change', 'update public.coupons set discount_percent=8 returning store_id as store', [], own);
      await expect('only own listings can be deleted', 'delete from public.products where active returning store_id as store', [], own);
      await expect('product ownership immutable', 'update public.products set store_id=$1', [other], '42501');
      await expect('no listing creation for foreign stores', productInsert, [other,photoPrefix+other+'/sample.webp'], '42501');
      await expect('no access to other click counts', 'select * from public.owner_product_click_counts($1)', [other], []);
      await expect('no access to admin reports', summary, [], '42501');
      await expect('no complaints data', complaints, [], '42501');
      await expect('no store applications', findStores, [''], '42501');
      await expect('no shopper accounts', findPeople, [''], '42501');
      await expect('role data excluded in catalog', 'select owner_id from public.stores', [], '42501');
      await expect('cannot change public search settings', searchConfig, [], []);
      await expect('no raw view insert', 'insert into public.product_views(product_id) select id from public.products where active', [], '42501');
      await expect('cannot upload in foreign directory', objectInsert, [other + '/new.webp'], '42501');
      await expect('no update of foreign storage object', 'update storage.objects set name=$1 where name=$2 returning name',
        [other+'/new.webp',other+'/sample.webp'], []);
      await expect('no delete of foreign storage object', 'delete from storage.objects where name=$1 returning name', [other+'/sample.webp'], []);
      if (owner) {
        const folder = storeId(i);
        await expect('own product creation', productInsert, [folder,photoPrefix+folder+'/sample.webp'], own);
        await expect('cannot link another store image', productInsert, [folder,photoPrefix+other+'/sample.webp'], '23514');
        await expect('can upload in own folder', objectInsert, [folder + '/new.webp'], []);
        await expect('cannot write outside bucket', 'insert into storage.objects(bucket_id,name) values ($1,$2)',
          ['other-bucket',folder+'/new.webp'], '42501');
        await expect('own click counts', 'select count(*)::int as n from public.owner_product_click_counts($1)', [folder], n(2));
        await expect('metadata visibility in active store', objectRead, [folder+'/sample.webp'], []);
        // 0038 baseline observation: there is no manager SELECT policy for ordinary uploads.
        // A delete with a name predicate therefore cannot remove a failed upload.
        await expect('active store orphan deletion by path through migration 0038',
          'with changed as (delete from storage.objects where bucket_id=$1 and name=$2 returning 1) select count(*)::int as n from changed',
          ['product-images',folder+'/unused.webp'],n(0));
      }
    });
  }
  for (const [label, aal, session, allowed] of [
    ['admin before MFA','aal1',4,false],
    ['admin after MFA','aal2',4,true],
    ['admin missing session','aal2',0,false],
    ['admin unrelated session','aal2',3,false],
  ]) {
    await testRole(label, 4, aal, async expect => {
      await expect('role, MFA and session combined', 'select public.is_platform_admin() as ok', [], [{ok:allowed}]);
      await expect('store summaries', summary, [], allowed ? n(2) : '42501');
      await expect('complaints access', complaints, [], allowed ? n(0) : '42501');
      await expect('store search with bound text', findStores, ['sample-1'], allowed ? n(1) : '42501');
      await expect('shopper search with bound text', findPeople, ['user3@example.invalid'], allowed ? n(1) : '42501');
      await expect('public search settings', searchConfig, [], allowed ? [{id:1}] : []);
    },session);
  }
}

async function inventory() {
  step = 'migration inventory';
  const tableRows = await query("select tablename, rowsecurity from pg_tables where schemaname='public'");
  assert.ok(tableRows.length > 0 && tableRows.every(row => row.rowsecurity));
  const functionRows = await query(`
    select proname, prosecdef, proconfig, prosrc ~* '\\mexecute\\M' as dynamic_sql,
           has_function_privilege('anon',p.oid,'EXECUTE') as guest
    from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
    where ns.nspname in ('public','search_quota','merchant_limits')
      and p.prolang in (select oid from pg_language where lanname in ('sql','plpgsql'))
    order by proname`);
  const definers = functionRows.filter(fn => fn.prosecdef);
  assert.ok(definers.length > 0);
  return {
    publicTablesWithRls: tableRows.length,
    functions: functionRows.length,
    dynamicSql: functionRows.filter(fn => fn.dynamic_sql).map(fn => fn.proname),
    securityDefiners: definers.length,
    definersWithoutFixedSearchPath: definers.filter(fn => !fn.proconfig?.some(c => c.startsWith('search_path='))).map(fn => fn.proname),
    anonymousDefiners: definers.filter(fn => fn.guest).map(fn => fn.proname),
  };
}

async function exerciseCleanup() {
  for (const file of ['0039_merchant_product_rate_limit.sql','0040_failed_upload_cleanup.sql']) {
    step = file;
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  step = 'cleanup fixtures';
  const folder = storeId(1);
  const path = i => folder + '/30000000-0000-4000-8000-' + String(i).padStart(12,'0') + '.webp';
  const claim = 'select public.request_failed_upload_cleanup($1,$2) as allowed';
  const remove = "delete from storage.objects where bucket_id='product-images' and name=$1 returning name";
  const visible = 'select name from storage.objects order by name';
  for (let i = 1; i <= 6; i++) {
    await query("insert into storage.objects values ('product-images',$1,$2,now() - ($3::int * interval '1 minute'))",
      [path(i),actorId(i === 4 ? 2 : 1),i === 3 ? 15 : 0]);
  }
  await query('update public.products set images = array_append(images,$1) where store_id=$2 and active', [photoPrefix+path(2),folder]);
  await query('update public.products set images = array_append(images,$1) where store_id=$2 and not active', [photoPrefix+path(5),folder]);
  for (const i of [0,2,3,4]) {
    await testRole('cleanup other role ' + i,i,i === 4 ? 'aal2' : 'aal1',async expect => {
      await expect('cannot claim another upload',claim,[folder,path(1)],i ? [{allowed:false}] : '42501');
      await expect('no storage metadata',visible,[],[]);
      await expect('cannot remove another upload',remove,[path(1)],[]);
    });
  }
  await testRole('cleanup missing session',1,'aal1',async expect => {
    await expect('no permission without valid login',claim,[folder,path(1)],'42501');
  },0);
  await testRole('cleanup uploader',1,'aal1',async expect => {
    await expect('no extra access before a claim',visible,[],[]);
    for (const [reason,file] of [['linked',path(2)],['older upload',path(3)],['other uploader',path(4)],
      ['inactive listing',path(5)],['missing upload',path(8)],['legacy name',folder+'/sample.webp']]) {
      await expect('rejects ' + reason,claim,[folder,file],[{allowed:false}]);
    }
    await expect('can claim recent unlinked upload',claim,[folder,path(1)],[{allowed:true}]);
    await query(claim,[folder,path(1)]);
    await expect('cannot renew same claim',claim,[folder,path(1)],[{allowed:false}]);
    await expect('only claimed object visible',visible,[],[{name:path(1)}]);
    await expect('only claimed object removable',remove,[path(1)],[{name:path(1)}]);
    await expect('protected listing photo remains',remove,[path(2)],[]);
    await expect('no cleanup of another recent upload',remove,[path(6)],[]);
    await expect('cannot attach claimed photo during removal',
      'update public.products set images=array[$1::text] where active returning store_id',[photoPrefix+path(1)],'23514');
    await expect('normal replacement remains possible',
      'update public.products set images=array[$1::text] where active returning store_id',[photoPrefix+path(6)],[{store_id:folder}]);
    await expect('normal upload remains possible',
      "insert into storage.objects(bucket_id,name,owner_id) values ('product-images',$1,$2)",[path(9),actorId(1)],[]);
    await db.exec('reset role');
    await query("insert into auth.sessions values ($1,$2,now(),now()+interval '1 day')", [sessionId(5),actorId(1)]);
    await query("select set_config('sample.sid',$1,true)", [sessionId(5)]);
    await db.exec('set local role authenticated');
    await expect('another session of the same uploader cannot view the claim',visible,[],[]);
    await expect('another session cannot use the claim',remove,[path(1)],[]);
    await query("select set_config('sample.sid',$1,true)", [sessionId(1)]);
    await db.exec('reset role');
    await query("update public.stores set status='paused' where id=$1",[folder]);
    await db.exec('set local role authenticated');
    await expect('paused store cannot see existing claim',visible,[],[]);
    await expect('paused store cannot authorize another cleanup',claim,[folder,path(6)],[{allowed:false}]);
    await db.exec('reset role');
    await query("update public.stores set status='active' where id=$1",[folder]);
    await query("update merchant_limits.failed_uploads set claimed_at = now()-interval '2 minutes'");
    await db.exec('set local role authenticated');
    await expect('expired permission hidden',visible,[],[]);
    await expect('expired permission cannot delete',remove,[path(1)],[]);
  });
}

try {
  const applied = await bootstrap();
  const scope = await inventory();
  await seed();
  await exercise();
  const baseline = checks.length;
  await exerciseCleanup();
  console.log(JSON.stringify({scope:'local synthetic PGlite through 0040',applied:applied+2,passed:checks.length,
    through0038:baseline,cleanup:checks.length-baseline,inventoryThrough0038:scope,inventory:await inventory(),checks},null,2));
  const beforeDetached = checks.length;
  for (const file of ['20261221201500_require_sale_multiple_50.sql', '20261221230755_detached_product_images.sql', '20261224143800_sale_multiple_ten.sql', '20261226000000_tighten_merchant_direct_writes.sql']) {
    step = file;
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  await db.exec(await readFile(new URL('20261228000200_index_image_references.sql', migrations), 'utf8'));
  const { exerciseDetachedImages } = await import('./detached-images.mjs');
  await exerciseDetachedImages({ db, query, testRole, actorId, storeId, sessionId, photoPrefix });
  console.log(JSON.stringify({scope:'local synthetic PGlite detached images',passed:checks.length-beforeDetached,
    checks:checks.slice(beforeDetached)},null,2));
  const beforeMerchant = checks.length;
  await testRole('fixed store identity', 1, 'aal1', async expect => {
    for (const field of ['name_ar', 'name_en', 'description_ar', 'description_en']) {
      await expect('owner cannot update ' + field, "update public.stores set " + field + "='Edited' where id=$1", [storeId(1)], '42501');
    }
    await expect('owner can still update address', "update public.stores set address_en='New address' where id=$1 returning id", [storeId(1)], [{id:storeId(1)}]);
  });
  await testRole('server-owned merchant fields', 1, 'aal1', async expect => {
    const args = [storeId(1), photoPrefix + storeId(1) + '/sample.webp'];
    const insert = "insert into public.products(store_id,name_ar,name_en,category,price_egp,images";
    const values = " values ($1,'عينة','Sample','women',300,array[$2::text]";
    for (const field of ['created_at', 'updated_at']) {
      await expect('reject explicit ' + field, insert + ',' + field + ')' + values + ",now()+interval '1 day')", args, '42501');
      await expect('cannot change ' + field, 'update public.products set ' + field + '=now() where store_id=$1', [storeId(1)], '42501');
    }
    await expect('ordinary listing still inserts', insert + ')' + values + ') returning store_id as store', args, [{store:storeId(1)}]);
    await expect('price can still change', 'update public.products set price_egp=300 where store_id=$1 and active returning store_id as store', [storeId(1)], [{store:storeId(1)}]);
    await expect('reject coupon creation', "insert into public.coupons(store_id,title_ar,title_en,code,discount_percent) values ($1,'عينة','Sample','CLOSED',12)", [storeId(1)], '42501');
    await expect('reject coupon edits', 'update public.coupons set discount_percent=10 where store_id=$1', [storeId(1)], '42501');
  });
  console.log(JSON.stringify({scope:'merchant writes',passed:checks.length-beforeMerchant,checks:checks.slice(beforeMerchant)}));
  await db.exec(await readFile(new URL('20261227000100_merchant_product_creation.sql', migrations), 'utf8'));
  const { exerciseMerchantCreation } = await import('./merchant-creation.mjs');
  await exerciseMerchantCreation({ db, query, testRole, actorId, storeId, sessionId, photoPrefix });
  console.log('PASS merchant product creation and replay');
  const beforeCapacity = checks.length;
  step = 'storage capacity';
  await db.exec(await readFile(new URL('20261225225220_bound_store_storage_objects.sql', migrations), 'utf8'));
  const folder = storeId(1) + '/';
  const [{ total }] = await query("select count(*)::int as total from storage.objects where bucket_id='product-images' and name like $1", [folder+'%']);
  await query("insert into storage.objects(bucket_id,name) select 'product-images',$1||i||'.webp' from generate_series(1,20-$2::int) i", [folder,total]);
  const upload = "insert into storage.objects(bucket_id,name) values ('product-images',$1)";
  await testRole('storage reserve',1,'aal1',async expect => {
    await expect('two replacement slots available',upload+",('product-images',$2)",[folder+'new.webp',folder+'next.webp'],[]);
    await expect('bulk uploads respect the bound',upload+",('product-images',$2),('product-images',$3)",[folder+'a.webp',folder+'b.webp',folder+'c.webp'],'42501');
    await expect('reserve is not permission to upload elsewhere',upload,[storeId(2)+'/other.webp'],'42501');
  });
  await query(upload+",('product-images',$2)",[folder+'a.webp',folder+'b.webp']);
  await testRole('full folder',1,'aal1',async expect => {
    await expect('unattached upload denied',upload,[folder+'orphan.webp'],'42501');
    await expect('nested upload denied',upload,[folder+'nested/orphan.webp'],'42501');
  });
  await testRole('other folder',2,'aal1',async expect => {
    await expect('independent capacity',upload,[storeId(2)+'/own.webp'],[]);
  });
  console.log(JSON.stringify({scope:'storage capacity',passed:checks.length-beforeCapacity}));
  step = 'catalog pagination and facets';
  await db.exec(await readFile(new URL('20261225225925_paged_catalog.sql', migrations), 'utf8'));
  await db.exec(await readFile(new URL('20261226083712_directory_area.sql', migrations), 'utf8'));
  const { exerciseCatalogPages } = await import('./catalog-page.mjs');
  await exerciseCatalogPages({ db, query, photoPrefix });
  console.log('PASS catalog pagination and facets');
  step = 'discovery cursor and filters';
  await db.exec(await readFile(new URL('20261225230017_discovery_cursor.sql', migrations), 'utf8'));
  await db.exec(await readFile(new URL('20261225231110_optimize_discovery_and_favorites.sql', migrations), 'utf8'));
  await db.exec(await readFile(new URL('20261228000300_search_projection.sql', migrations), 'utf8'));
  const { exerciseDiscovery } = await import('./discovery-pages.mjs');
  await exerciseDiscovery({ db, query, testRole, storeId });
  console.log('PASS discovery cursor and filters');
  step = 'sitemap dates and partitions';
  await db.exec(await readFile(new URL('20261225230218_projected_catalog_sitemap.sql', migrations), 'utf8'));
  const { exerciseSitemap } = await import('./sitemap.mjs');
  await exerciseSitemap({ db, query, photoPrefix });
  console.log('PASS sitemap dates and partitions');
  const { exerciseApplicationRetries } = await import('./application-retries.mjs');
  await exerciseApplicationRetries({ db, query, testRole, actorId });
  console.log('PASS application and search retries');
  await db.exec(await readFile(new URL('../bootstrap/catalog_cache.sql', migrations), 'utf8'));
  await db.exec(await readFile(new URL('20261227000200_catalog_scopes.sql', migrations), 'utf8'));
  await db.exec(await readFile(new URL('20261228000100_product_statement_revisions.sql', migrations), 'utf8'));
  const { exerciseScopes } = await import('./catalog-scopes.mjs');
  await exerciseScopes({ db, query, storeId });
  console.log('PASS catalog revision isolation');
  step = 'owner photo summary';
  await db.exec(await readFile(new URL('20261228000400_owner_photo_summary.sql', migrations), 'utf8'));
  await query("update storage.objects set created_at = now() - interval '25 hours' where name=$1", [folder+'a.webp']);
  const summary = 'select public.owner_photo_summary($1) as stats';
  await testRole('photo usage',1,'aal1',async expect => {
    await expect('counts cover staging slots', 'select (stats->>\'stored\')::int as n from ('+summary+') t',[storeId(1)],[{n:22}]);
    await expect('old unlinked file needs review','select (stats->>\'review\')::int > 0 as flagged from ('+summary+') t',[storeId(1)],[{flagged:true}]);
    await expect('no cross-store counts',summary,[storeId(2)],'42501');
  });
  await testRole('private photo summary',0,'',async expect => {
    await expect('no public counts',summary,[storeId(1)],'42501');
  });
  console.log('PASS private photo summary');
  step = 'public pin bounds';
  await db.exec(await readFile(new URL('20261228000500_public_pin_bounds.sql', migrations), 'utf8'));
  await testRole('pin bounds',0,'',async expect => {
    await db.exec('reset role');
    await query('update public.stores set latitude=30,longitude=31 where id=$1',[storeId(1)]);
    await query("update public.stores set latitude=29,longitude=34,status='paused' where id=$1",[storeId(2)]);
    await db.exec('set local role anon');
    await expect('only active coordinates included',
      "select b from jsonb_array_elements(public.cc_pin_bounds()) b where b->>'area_id'='test-zone'",[],
      [{ b:{area_id:'test-zone',south:30,north:30,west:31,east:31,needs_link:false} }]);
  });
  console.log('PASS public pin bounds');
  step = 'generated columns with merchant writes';
  await exerciseMerchantCreation({ db, query, testRole, actorId, storeId, sessionId, photoPrefix });
  console.log('PASS product creation and replay after search migration');
  step = 'privacy cutover and retention';
  const beforePrivacy = checks.length;
  const { exercisePrivacy } = await import('./privacy.mjs');
  const migrate = async () => {
    step = '20261227175150_minimize_consent_evidence.sql';
    await db.exec(await readFile(new URL(step, migrations), 'utf8'));
  };
  const restore = process.argv.includes('--restore')
    ? saved => new PGlite({loadDataDir:saved,extensions:{pgcrypto,pg_trgm}}) : undefined;
  await exercisePrivacy({ db, query, testRole, actorId, storeId, sessionId, migrate, restore });
  console.log(JSON.stringify({scope:'privacy cutover, deletion and retention',passed:checks.length-beforePrivacy}));
  if (process.argv.includes('--restore')) {
    step = 'offline database and media restore';
    const { restoreDrill } = await import('./restore-drill.mjs');
    await restoreDrill({db,PGlite,pgcrypto,photoPrefix});
  }
  step = 'gradual column rollout on synthetic rows';
  const { exerciseBackfill } = await import('./backfill-drill.mjs');
  await exerciseBackfill(db);
  console.log('PASS offline staged backfill, pause, resume, stale batches and NOT NULL');
} catch (error) {
  console.error(step, error.code, error.message, error.actual, error.expected);
  process.exitCode=1;
} finally {
  await db.close();
}
