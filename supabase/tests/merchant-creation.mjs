// Run inside the offline role-isolation fixtures after merchant column grants.
export async function exerciseMerchantCreation({ db, query, testRole, actorId, storeId, sessionId, photoPrefix }) {
  const shop = storeId(1);
  const key = '50000000-0000-4000-8000-000000000001';
  const other = '50000000-0000-4000-8000-000000000002';
  const image = photoPrefix + shop + '/sample.webp';
  const input = JSON.stringify({
    id: key, store_id: storeId(2), name_ar: 'قميص', name_en: 'New shirt', category: 'men',
    price_egp: 150, discount_percent: 0, sizes: ['S'], colors: ['White'], images: [image],
    available: true, active: false, created_at: '2099-01-01', updated_at: '2099-01-01',
    piece_type: 'Shirt', pattern: 'Solid', fabric: 'Cotton',
  });
  const lookup = 'select id from public.merchant_create_product($1,$2)';
  const submit = 'select id from public.merchant_create_product($1,$2,$3)';
  const count = "select count(*)::int as n from public.products where name_en='New shirt'";
  await testRole('creation guest', 0, '', async expect => {
    await expect('request IDs are private', 'select request_id from merchant_limits.product_creations', [], '42501');
    await expect('no replay', lookup, [shop, key], '42501');
    await expect('no create', submit, [shop, key, input], '42501');
  });
  for (const actor of [2, 3]) {
    await testRole('creation other account ' + actor, actor, 'aal1', async expect => {
      await expect('no foreign replay', lookup, [shop, key], '42501');
      await expect('no foreign create', submit, [shop, key, input], '42501');
    });
  }
  await testRole('keyed creation', 1, 'aal1', async expect => {
    await expect('no pre-existing result', lookup, [shop, key], []);
    await expect('cannot create for another store', submit, [storeId(2), key, input], '42501');
    await expect('requires own upload', submit, [shop, key, JSON.stringify({
      ...JSON.parse(input), images: [photoPrefix + shop + '/40000000-0000-4000-8000-000000000001.webp'],
    })], '23514');
    await expect('sale checks still run', submit, [shop, key, JSON.stringify({ ...JSON.parse(input), price_egp: 21 })], '23514');
    await expect('failed writes leave no reservation', lookup, [shop, key], []);
    const [{ id }] = await query(submit, [shop, key, input]);
    await expect('server owns ID and timestamps', "select id<>$1 and active and created_at<now()+interval '1 minute' and updated_at<now()+interval '1 minute' as ok,store_id from public.products where id=$2", [key, id], [{ok:true, store_id:shop}]);
    await expect('replay', lookup, [shop, key], [{id}]);
    await expect('another submit does not report a new insert', submit, [shop, key, input], []);
    await query(submit, [shop, key, input]);
    await expect('exactly one listing after retry', count, [], [{n:1}]);
    await expect('no linked upload cleanup', 'select public.request_failed_upload_cleanup($1,$2) as allowed', [shop, shop+'/sample.webp'], [{allowed:false}]);
    await expect('cannot change the binding', 'update merchant_limits.product_creations set request_id=$1', [other], '42501');
    await expect('cannot forget a creation', 'delete from merchant_limits.product_creations', [], '42501');
    await query('update public.products set price_egp=180, images=array[$1::text] where id=$2', [photoPrefix + shop + '/unused.webp', id]);
    await expect('later edits survive retries', 'select price_egp::int as price from public.merchant_create_product($1,$2)', [shop, key], [{price:180}]);
    await db.exec('reset role');
    await query("insert into public.store_members(store_id,profile_id,member_role) values ($1,$2,'manager')", [shop,actorId(2)]);
    await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true)", [actorId(2),sessionId(2)]);
    await db.exec('set local role authenticated');
    await expect('second manager of same store cannot replay', lookup, [shop,key], []);
    await expect('second manager cannot enumerate keys', 'select request_id from merchant_limits.product_creations', [], []);
    await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true)", [actorId(1),sessionId(1)]);
    await query(submit, [shop, other, input]);
    await expect('a distinct action can create an identical listing', count, [], [{n:2}]);
    await query('delete from public.products where id=$1', [id]);
    await expect('deleted listing is not recreated', submit, [shop, key, input], 'P0002');
  });
}
