// Only invoked on the transient database from role-isolation.mjs. No credentials.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const rows=async db=>(await db.query(`
 select p.id,p.price_egp,p.available,image, o.name
 from public.products p cross join lateral unnest(p.images) as image
 join storage.objects o on o.bucket_id='product-images' and image=$1||o.name
 order by p.id, image`,[db.prefix])).rows;

export async function restoreDrill({db,PGlite,pgcrypto,photoPrefix}){
  const start=Date.now();
  const read=instance=>rows({query:instance.query.bind(instance),prefix:photoPrefix});
  const before=await read(db);
  assert.ok(before.length>0,'Need at least one linked synthetic image');
  const art=await readFile(new URL('../../public/cairo-clothes-hanger.png',import.meta.url));
  const archive=new Map(before.map(({name})=>[name,Buffer.from(art)]));
  const saved=await db.dumpDataDir('none');
  const restored=new PGlite({loadDataDir:saved,extensions:{pgcrypto}});
  try {
    const after=await read(restored);
    assert.deepEqual(after,before);
    const recovered=new Map([...archive].map(([name,value])=>[name,Buffer.from(value)]));
    const valid=()=>after.every(({name})=>recovered.has(name)&&digest(recovered.get(name))===digest(archive.get(name)));
    assert.ok(valid());
    recovered.delete(after[0].name);
    assert.equal(valid(),false);
    const roles=async instance=>(await instance.query("select has_table_privilege('anon','public.products','UPDATE') as can_modify,relrowsecurity from pg_class where oid='public.products'::regclass")).rows;
    assert.deepEqual(await roles(restored),await roles(db));
    assert.deepEqual(await roles(restored),[{can_modify:false,relrowsecurity:true}]);
    console.log('PASS isolated restore',JSON.stringify({linkedRows:after.length,assets:archive.size,ms:Date.now()-start}));
  }finally{await restored.close();}
}
