import assert from 'node:assert/strict';

// Called from role-isolation after the dated migrations. Fixtures always roll back.
export async function exerciseDiscovery({ db, query, testRole, storeId }) {
  await testRole('paged discovery', null, 'aal1', async expect => {
    await db.exec('reset role');
    for (const i of [1, 2]) {
      await query("update public.stores set slug=$1 where id=$2", [i === 1 ? 'star-trend-50a401bb' : 'lotus-flower-0935b5e1', storeId(i)]);
      await query(`insert into public.products(store_id,name_ar,name_en,category,price_egp,sizes,images,colors,piece_type,available)
        select $1::uuid,'جَاكِيت '||n,'Grey Jacket '||n,
          (case when $2=1 then 'men' else 'women' end)::public.product_category,
          100+n*10,array[case when n=13 then 'XXXXXL' else 'L' end],
          array['https://njngevsrmxecrpwfhzdx.supabase.co/storage/v1/object/public/product-images/'||$1::text||'/sample.webp'],
          array['Grey'],'Jacket',n<>13 from generate_series(1,13) n`,[storeId(i),i]);
    }
    await db.exec(`insert into public.coupons(store_id,product_id,title_ar,title_en,code,discount_percent)
      select store_id,id,'خصم','Offer','PAGED',15 from public.products
      where name_en='Grey Jacket 1' and category='men'`);
    await db.exec('set local role anon');
    const load = async (f = {}, after = null) => (await query('select public.cc_discovery_page($1::jsonb,$2::jsonb) payload',
      [JSON.stringify(f), after && JSON.stringify(after)]))[0].payload;
    for (const order of ['featured','ascending','descending']) {
      const filter = { order, columns:2, query:'جاكيت رَمادي', metadata:true };
      const first = await load(filter);
      const next = await load(filter, first.cursor);
      assert.equal(first.rows.length,20);
      assert.equal(next.rows.length,6);
      assert.equal(next.cursor,null);
      assert.equal(first.total,26);
      assert.equal(next.total,26);
      assert.equal((await load({...filter,skipTotal:true},first.cursor)).total,null);
      assert.equal((await load({...filter,skipTotal:true})).total,26);
      assert(!('cc_terms' in first.rows[0]));
      assert.ok(first.sizes.includes('XXXXXL'));
      const rows=[...first.rows,...next.rows];
      assert.equal(new Set(rows.map(x=>x.id)).size,26);
      if (order==='featured') assert.deepEqual(rows.slice(0,4).map(x=>x.store_id),[1,1,2,2].map(storeId));
      else assert.ok(rows.slice(1).every((p,i)=>order==='ascending'? p.price_egp>=rows[i].price_egp : p.price_egp<=rows[i].price_egp));
    }
    const men = await load({query:'men',area:'test-zone',attributes:{piece_type:'Jacket'}});
    assert.equal(men.total,13);
    assert.equal(men.badges.length,1);
    assert.equal(men.badges[0].discount_percent,15);
    assert.ok(!('code' in men.badges[0]));
    assert.equal((await load({ query:'acket', category:'men' })).total,13);
    assert.equal((await load({ query:'رَمادي جاك' })).total,26);
    assert.deepEqual(men.stores.map(s=>s.id),[storeId(1)]);
    assert.ok(!('owner_id' in men.stores[0]));
    assert.equal((await load({area:'other'})).total,0);
    assert.equal((await load({area:'other',nearby:[storeId(1)],size:'5XL+'})).total,1);
    assert.equal((await load({nearby:[]})).total,0);
    assert.equal((await load({size:'5XL+',onlyAvailable:true})).total,0);
    assert.equal((await load({maxPrice:120,attributes:{color:'Grey'}})).total,4);
    const ids = men.rows.slice(-3).map(row=>row.id);
    assert.equal((await load({ids})).total,3);
    await expect('bounded comparison', "select public.cc_discovery_page($1)", [JSON.stringify({ids:[...ids,ids[0]]})],'22023');
    await expect('RLS excludes unpublished pieces', "select (public.cc_discovery_page()->>'total')::int as n",[],[{n:28}]);
  });
}
