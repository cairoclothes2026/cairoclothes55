// Extends the offline PGlite fixtures in role-isolation.mjs. The DELETE below
// models the Storage API's RLS check on a synthetic table, never a real bucket.
export async function exerciseDetachedImages({ db, query, testRole, actorId, storeId, sessionId, photoPrefix }) {
  const shop = storeId(1);
  const [old, shared, kept, replacement] = [1,2,3,4].map(i => shop + '/40000000-0000-4000-8000-00000000000' + i + '.webp');
  for (const path of [old, shared, kept, replacement]) {
    await query("insert into storage.objects values ('product-images',$1,$2,now()-interval '1 year')",
      [path, actorId(path === old ? 2 : 1)]);
  }
  const [{ id: listing }] = await query(
    'update public.products set images=array[$1::text,$2::text,$3::text] where store_id=$4 and active returning id',
    [photoPrefix + old, photoPrefix + shared, photoPrefix + kept, shop]);
  const [{ id: inactive }] = await query(
    'update public.products set images=array[images[1],$1::text] where store_id=$2 and not active returning id',
    [photoPrefix + shared, shop]);
  const lookup = 'select public.list_detached_product_images($1,$2) as paths';
  const remove = "delete from storage.objects where bucket_id='product-images' and name=$1 returning name";
  const replace = 'update public.products set images[1]=$1 where id=$2 returning id';
  const drop = 'delete from public.products where id=$1 returning id';
  const params = [shop, listing];
  const none = [{ paths: [] }];

  await testRole('detached photos guest', 0, '', async expect => {
    await expect('no lookup', lookup, params, '42501');
  });
  await db.exec("set default_transaction_isolation='repeatable read'");
  try {
    await testRole('detached photos fixed snapshot', 1, 'aal1', async expect => {
      await expect('cannot attach using a stale snapshot', replace, [photoPrefix + replacement, listing], '40001');
    });
  } finally {
    await db.exec('reset default_transaction_isolation');
  }
  await testRole('detached photos', 1, 'aal1', async expect => {
    // expect() rolls each statement back to its savepoint.
    await expect('product deletion rolled back', drop, [listing], [{ id: listing }]);
    await expect('no claim after rollback', lookup, params, none);
    await expect('uncommitted photo cannot be removed', remove, [old], []);
    await query(replace, [photoPrefix + replacement, listing]);
    await expect('only the replaced image is offered', lookup, params, [{ paths: [old] }]);
    await expect('current photo stays protected', remove, [replacement], []);
    await expect('unchanged gallery photo stays protected', remove, [kept], []);
    await expect('exact old object removable even from a former uploader', remove, [old], [{ name: old }]);
    await expect('cleanup cannot overwrite or move the old object',
      'update storage.objects set name=$2 where name=$1 returning name', [old, shop + '/unexpected.webp'], []);
    await expect('no reattachment while removal is pending', replace, [photoPrefix + old, inactive], '23514');
    await expect('no lookup under another listing', lookup, [shop, inactive], none);
    await expect('no lookup under another store', lookup, [storeId(2), listing], none);
    await db.exec('reset role');
    await query("insert into auth.sessions values ($1,$2,now(),now()+interval '1 day')", [sessionId(6), actorId(1)]);
    await query("select set_config('sample.sid',$1,true)", [sessionId(6)]);
    await db.exec('set local role authenticated');
    await expect('another session of the same owner cannot claim', lookup, params, none);
    await expect('another session cannot remove', remove, [old], []);
    await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true)", [actorId(2),sessionId(2)]);
    await expect('the original uploader has no claim in another shop', lookup, params, none);
    await expect('the original uploader cannot remove it', remove, [old], []);
    await query("select set_config('sample.actor',$1,true),set_config('sample.sid',$2,true)", [actorId(1),sessionId(1)]);
    await query(remove, [old]);
    await expect('already removed paths are not listed again', lookup, params, none);
    await db.exec('reset role');
    await query("insert into storage.objects(bucket_id,name,owner_id) values ('product-images',$1,$2)", [old, actorId(1)]);
    await db.exec('set local role authenticated');
    await expect('a fresh upload at the old path is a different object', remove, [old], []);

    await query(drop, [listing]);
    await expect('deletion offers only unshared paths', lookup, params, [{ paths: [kept, replacement] }]);
    await expect('shared inactive gallery photo cannot be removed', remove, [shared], []);
    await db.exec('reset role');
    await expect('shared photo still exists', 'select name from storage.objects where name=$1', [shared], [{name:shared}]);
    await db.exec('set local role authenticated');
    await query(drop, [inactive]);
    await expect('last reference removed', lookup, [shop, inactive], [{ paths: [shared] }]);
    await expect('last reference releases the object', remove, [shared], [{ name: shared }]);
    await db.exec('reset role');
    await query("update merchant_limits.failed_uploads set claimed_at=now()-interval '2 minutes' where object_name=$1", [shared]);
    await db.exec('set local role authenticated');
    await expect('expired removal authorization fails closed', remove, [shared], []);
  });
}
