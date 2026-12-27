import assert from 'node:assert/strict';

// Run last in the disposable in-memory database. Each UPDATE needs its own
// transaction because products.updated_at uses the transaction's timestamp.
export async function exerciseSitemap({ db, query, photoPrefix }) {
  const store = '66000000-0000-4000-8000-000000000001';
  const product = '67000000-0000-4000-8000-000000000001';
  await db.exec(`
    insert into public.areas(id,name_ar,name_en) values ('b4-zone','منطقة','B4'),('b4-empty','منطقة','Empty');
    insert into public.stores(id,slug,name_ar,name_en,area_id,address_ar,address_en,status)
      values ('${store}','b4-shop','محل','B4 Shop','b4-zone','عنوان','Test','active');
    insert into storage.objects(bucket_id,name) values ('product-images','${store}/sample.webp');
  `);
  await query(`
    insert into public.products(id,store_id,name_ar,name_en,category,price_egp,discount_percent,
      sizes,images,available,active)
    values ($1,$2,'بولو بني','Brown polo','men',550,0,array['M'],array[$3::text],true,true)
  `, [product,store,photoPrefix+store+'/sample.webp']);
  async function read(kind, page = 1) {
    await db.exec('set role anon');
    try {
      return (await query('select public.catalog_sitemap($1,$2) result',[kind,page]))[0].result;
    } finally {
      await db.exec('reset role');
    }
  }
  async function verify() {
    const stamp = (await read('products')).find(row => row.id===product);
    assert.deepEqual(Object.keys(stamp).sort(),['changed','id']);
    const ms = Date.parse(stamp.changed);
    assert.equal(ms,Date.parse((await read('stores')).find(row => row.id==='b4-shop').changed));
    const areas = await read('locations');
    assert.equal(ms,Date.parse(areas.find(row => row.id==='b4-zone').changed));
    assert.ok(!areas.some(row => row.id==='b4-empty'));
    const summary = await read('index');
    assert.equal(summary.pageSize,1000);
    assert.equal(ms,Date.parse(summary.categories.men));
    assert.equal(ms,Date.parse(summary.latest));
    return ms;
  }
  let stamp = await verify();
  for (const edit of ['price_egp=560','available=false']) {
    await new Promise(resolve => setTimeout(resolve,10));
    await query('update public.products set '+edit+' where id=$1',[product]);
    const next = await verify();
    assert.ok(next > stamp,edit+' must advance lastmod');
    stamp = next;
  }
  await query('update public.products set active=false where id=$1',[product]);
  assert.ok(!(await read('products')).some(row => row.id===product));
  await query("update public.stores set status='pending' where id=$1",[store]);
  assert.ok(!(await read('stores')).some(row => row.id==='b4-shop'));
  assert.ok(!(await read('locations')).some(row => row.id==='b4-zone'));
  await assert.rejects(read('products',0),{ code:'22023' });
  await assert.rejects(read('coupons'),{ code:'22023' });
  // Grow a separate area after checking lastmod to exercise real page boundaries.
  await db.exec(`
    insert into public.stores(id,slug,name_ar,name_en,area_id,address_ar,address_en,status)
      select ('68000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
        'b4-large-'||i,'محل','B4 sample','b4-zone','عنوان','Test','active'
      from generate_series(1,1001) i;
  `);
  const total = (await read('index')).stores;
  const first = await read('stores');
  const second = await read('stores',2);
  const combined = [...first,...second];
  assert.equal(first.length,1000);
  assert.equal(combined.length,total);
  assert.equal(new Set(combined.map(row => row.id)).size,total);
  assert.equal(combined.filter(row => row.id.startsWith('b4-large-')).length,1001);
  assert.deepEqual(await read('stores',3),[]);
  const [permission] = await query(`select has_function_privilege(
    'authenticated','public.catalog_sitemap(text,integer)','execute') allowed`);
  assert.equal(permission.allowed,false);
}
