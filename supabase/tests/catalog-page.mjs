import assert from 'node:assert/strict';

// PGlite only. Roll back fixtures before the next isolation suite runs.
export async function exerciseCatalogPages({ db, query, photoPrefix }) {
  await db.exec('begin');
  try {
    await db.exec(`
      insert into public.areas (id,name_ar,name_en) values ('b1-zone','منطقة','B1 area');
      insert into public.stores(id,slug,name_ar,name_en,area_id,address_ar,address_en,status)
        select ('61000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
          'b1-store-'||i,'محل','A B1 Store','b1-zone','عنوان','Test',
          case when i=27 then 'pending'::public.store_status else 'active'::public.store_status end
        from generate_series(1,27) i;
      insert into storage.objects(bucket_id,name)
        select 'product-images',id::text||'/sample.webp' from public.stores where area_id='b1-zone';
    `);
    await query(`
      insert into public.products(store_id,name_ar,name_en,category,price_egp,discount_percent,
        sizes,images,available,active,created_at)
      select id,'قطعة','B1 piece','kids',200,10,
        case when i=1 then array['٦XL','4Y'] else array['XXL','٤٢'] end,
        array[$1::text||id::text||'/sample.webp'],i<>2,i<>3,'2026-01-01'
      from public.stores cross join generate_series(1,3) i
      where area_id='b1-zone' and slug<>'b1-store-26'
    `, [photoPrefix]);
    await db.exec('set local role anon');
    const rpc = async args => (await query('select public.catalog_page(' + args + ') result'))[0].result;
    const one = await rpc("'category','kids','b1-zone'");
    const two = await rpc("'category','kids','b1-zone',p_page=>2");
    const three = await rpc("'category','kids','b1-zone',p_page=>3");
    assert.deepEqual([one.totalProducts,one.products.length,two.products.length,three.products.length], [50,24,24,2]);
    const all = [one,two,three].flatMap(x => x.products.map(p => p.id));
    assert.deepEqual(all,[...new Set(all)].sort(), 'stable IDs break creation-time ties');
    assert.ok(one.sizes.includes('٦XL') && two.sizes.includes('XXL'));
    assert.ok(one.stores.every(s => one.products.some(p => p.storeId === s.id)));
    assert.ok(!JSON.stringify(one).includes('owner_id'));
    const large = await rpc("'category','kids','b1-zone','5XL+',180,true");
    assert.equal(large.totalProducts,25);
    const lower = await rpc("'category','kids','b1-zone','5XL+',179.99,true");
    assert.equal(lower.totalProducts,0);
    assert.deepEqual(lower.sizes,one.sizes);
    assert.deepEqual(lower.areas,one.areas);
    const unavailable = await rpc("'category','kids','b1-zone','2xl',180,true");
    assert.equal(unavailable.totalProducts,0);
    const numeric = await rpc("'category','kids','b1-zone','42'");
    assert.equal(numeric.totalProducts,25);

    const directory = await rpc("'directory','kids'");
    assert.equal(directory.products.length,0);
    assert.equal(directory.stores.length,24);
    assert.ok(directory.stores.every(s=>s.products===2 && s.coverId && !('whatsapp' in s)));
    const next = await rpc("'directory','kids',p_store_page=>2");
    assert.equal(next.stores.filter(s=>s.areaId==='b1-zone').length,1);
    assert.ok(!next.stores.some(s=>directory.stores.some(first=>first.id===s.id)));

    // Filter before counting and LIMIT, independent of both category and page.
    const filtered = await rpc("'directory','kids','b1-zone',p_store_page=>2");
    assert.deepEqual([filtered.totalStores,filtered.stores.length,filtered.products.length],[25,1,0]);
    assert.equal(filtered.stores[0].areaId,'b1-zone');
    assert.equal(filtered.stores[0].products,2);
    const anyCategory = await rpc("'directory',p_area=>'b1-zone',p_store_page=>2");
    assert.deepEqual([anyCategory.totalStores,anyCategory.stores.length],[26,2]);
    assert.equal(anyCategory.stores.at(-1).products,0);
    const empty = await rpc("'directory','women','b1-zone'");
    assert.deepEqual([empty.totalStores,empty.stores],[0,[]]);
    assert.deepEqual(empty.areas,directory.areas);
    assert.deepEqual(filtered.areas,directory.areas);
    assert.ok(filtered.areas.some(a=>a.id==='test-zone'));
    assert.ok(filtered.areas.some(a=>a.id==='b1-zone'));
    assert.equal((await rpc("'directory',p_area=>'unknown-zone'")).totalStores,0);

    const area = await rpc("'location',p_area=>'b1-zone',p_page=>5,p_store_page=>2");
    assert.deepEqual([area.totalProducts,area.products.length,area.totalStores,area.stores.length],[50,2,26,2]);
    assert.equal(area.stores.at(-1).products,0);
    assert.equal(area.areas.length,1);
    assert.equal((await rpc("'location',p_area=>'b1-not-found'")).areas.length,0);
    const access = await query(`select has_function_privilege('authenticated',
       'public.catalog_page(text,public.product_category,text,text,numeric,boolean,integer,integer)','execute') allowed`);
    assert.equal(access[0].allowed,false);
  } finally {
    await db.exec('rollback');
  }
}
