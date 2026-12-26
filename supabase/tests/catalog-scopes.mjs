import assert from 'node:assert/strict';

export async function exerciseScopes({ db, query, storeId }) {
  await db.exec('begin');
  try {
    const [{ id }] = await query('select id from public.products where store_id=$1 and active limit 1', [storeId(1)]);
    const snap = async () => {
      await db.exec('set local role anon');
      const [{ stamps }] = await query("select array(select public.cc_scope_revision(scope) from unnest($1::text[]) scope) stamps",
        [['directory','catalog:areas','store:sample-1','store:sample-2','product:' + id]]);
      await db.exec('reset role');
      return stamps;
    };
    const first = await snap();
    assert.ok(first.every(s => /^[a-f0-9]{32}$/.test(s)), JSON.stringify(first));
    await query('update public.products set price_egp=310 where id=$1', [id]);
    const second = await snap();
    assert.deepEqual(first.map((x,i) => x !== second[i]), [false,false,true,false,true]);
    await query('update public.products set active=false where id=$1', [id]);
    const third = await snap();
    assert.notEqual(third[0],second[0]);
    assert.equal(third[4],null);
    assert.equal(third[3],first[3]);
    await db.exec("update public.areas set name_ar='المنطقة' where id='test-zone'");
    const fourth = await snap();
    assert.deepEqual(third.map((x,i) => x !== fourth[i]), [true,true,true,true,false]);
  } finally { await db.exec('rollback'); }
}
