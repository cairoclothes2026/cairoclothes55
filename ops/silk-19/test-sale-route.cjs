// Execute the unmodified request handlers from the staged Worker. Only their
// imported dependencies are stubbed. No network, filesystem or real DB in VM.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
// Supply the path to the staged merchant route after apply13.
const source = fs.readFileSync(path.resolve(process.argv[2]), 'utf8');
const code = source.replace(/import\{[^{}]*\}from"\.\/[^"]+\.js";/g, '')
  .replace('export{k as DELETE,T as GET,O as PATCH,D as POST};','({PATCH: O, POST: D})');
const script = new vm.Script(code, {filename: 'merchant-products.js'});
const store_id = 'ced74422-7540-4175-9ba4-e5de62234d6c';
const product_id = '843269d3-014f-4970-b224-2027a981ef0e';
const origin = 'https://site.invalid';
const row = {
  store_id, id: product_id, price_egp: 510, discount_percent: 15,
  images: [origin + '/first.jpg']
};
const full = {
  store_id, product_id, name_ar: 'قطعة', name_en: 'Piece', category: 'kids',
  price_egp: 510, discount_percent: 15, available: false,
  attributes:{piece_type:'Shirt',color:'Blue',fabric:'Cotton',pattern:'Solid'}
};
const quick = {
  store_id, product_id, action: 'price', previous_price_egp: 510,
  price_egp: 529.41
};

async function run(payload, options={}) {
  const method = options.method || 'PATCH';
  const trace = {rpc: [], writes: [], reads: [], uploads: 0, refreshed: 0};
  const product = {...row, ...options.existing};
  const from = table => {
    let fields = '', update, insert;
    const filters = {};
    const done = data => ({data, error:null, status:200});
    const finish = async () => {
      if (table === 'store_members') return done({member_role:'owner'});
      if (table === 'stores') return done({id:store_id,status:'active'});
      assert.equal(table, 'products');
      if (update || insert) {
        trace.writes.push({filters, update, insert});
        if (update && options.race) Object.assign(product, options.race);
      } else trace.reads.push({fields,filters});
      // PostgreSQL compares numeric columns by value, including 510.00 = 510.
      if (Object.entries(filters).some(([k,v]) => ['price_egp','discount_percent'].includes(k)
        ? Number(product[k]) !== Number(v) : String(product[k]) !== String(v))) return done(null);
      const saved = {...product, ...(update || insert || {})};
      return done(Object.fromEntries(fields.split(',').map(k => [k,saved[k]])));
    };
    return {
      select(s){ fields=s; return this; },
      eq(k,v){ filters[k]=v; return this; },
      not(){return this;},
      limit: async () => done([]),
      update(x){update=x; return this;},
      insert(x){insert=x; return this;},
      maybeSingle: finish, single: finish
    };
  };
  const db = {
    auth:{getUser:async()=>({data:{user:options.anonymous?null:{id:'member'}}})},
    from,
    rpc:async(name,args)=>{trace.rpc.push([name,args]); return {data:0};},
    storage:{from:()=>({
      upload:async()=>{trace.uploads++; return {error:null};},
      getPublicUrl:()=>({data:{publicUrl:origin+'/upload.jpg'}})
    })}
  };
  const handlers = script.runInNewContext({
    e:()=>{trace.refreshed++}, t:Response, n:async()=>db, r:async()=>true,
    i:5242880, a:'fake-images', o:()=> 'jpg', s:()=>true,
    Response, Request, URL, Blob, ReadableStream, crypto:globalThis.crypto
  });
  const headers = {origin:options.origin || origin};
  let body;
  if (method === 'POST' || options.multipart) {
    const data = {...payload};
    if (method === 'POST') delete data.product_id;
    body = new FormData();
    body.set('product',JSON.stringify(data));
    body.set('image',new Blob(['fake'],{type:'image/jpeg'}),'test.jpg');
  } else {
    body = JSON.stringify(payload);
    headers['content-type'] = 'application/json';
  }
  const req = new Request(origin+'/api/merchant/products',{method,headers,body});
  req.nextUrl = new URL(req.url);
  const result = await handlers[method](req);
  return {...trace, status:result.status, json:await result.json()};
}
function noSave(result,status=400,error='invalid_product'){
  assert.equal(result.status,status,JSON.stringify(result));
  assert.equal(result.json.error,error);
  assert.equal(result.rpc.length,0);
  assert.equal(result.uploads,0);
  assert.equal(result.writes.length,0);
  assert.equal(result.refreshed,0);
}
test('A concurrent change prevents restoring an unrounded legacy price',async()=>{
  const result=await run(full,{race:{price_egp:600}});
  assert.equal(result.status,404);
  assert.equal(result.refreshed,0);
});
test('Unchanged legacy pair may accompany a stock-only edit',async()=>{
  const result = await run(full,{existing:{price_egp:'510.00',discount_percent:'15.00'}});
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.json.product.available,false);
  assert.equal(result.json.product.price_egp,510);
  assert.equal(result.json.product.discount_percent,15);
  assert.equal(result.writes.length,1);
});
for (const [name,price,discount] of [
  ['without discount',477,0],['discounted',500,15],['discount only',510,10]
]) test('Reject misaligned full edit before quota: '+name,async()=>{
  noSave(await run({...full,price_egp:price,discount_percent:discount}));
});
test('A rejected multipart edit must not upload an image',async()=>{
  noSave(await run({...full,price_egp:500},{multipart:true}));
});
for (const method of ['PATCH','POST']) {
  for(const [price,discount] of [[529.41,15],[450,0]]) {
    test(method+' accepts aligned sale of EGP 450 at '+discount+'%',async()=>{
      const result = await run({...full,price_egp:price,discount_percent:discount},{method});
      assert.equal(result.status,method==='POST'?201:200,JSON.stringify(result));
      assert.equal(result.json.product.price_egp,price);
      assert.equal(result.json.product.discount_percent,discount);
      assert.equal(result.rpc.length,1);
      assert.equal(result.rpc[0][0],'reserve_merchant_product_write');
      assert.equal(result.writes.length,1);
      assert.equal(result.uploads,method==='POST'?1:0);
      assert.equal(result.refreshed,1);
    });
  }
}
test('POST cannot use legacy exemption and does not upload or spend quota',async()=>{
  noSave(await run(full,{method:'POST'}));
});
test('Quick PATCH checks sale using stored discount, ignoring a forged zero discount',async()=>{
  noSave(await run({...quick,price_egp:500,discount_percent:0}));
});
test('Quick PATCH accepts aligned final sale with both compare-and-set filters',async()=>{
  const result = await run(quick);
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.json.product.price_egp,529.41);
  assert.equal(result.json.product.discount_percent,15);
  assert.equal(result.writes.length,1);
  assert.deepEqual(result.writes[0].filters,{id:product_id,store_id,price_egp:510,discount_percent:15});
  assert.equal(result.rpc.length,0);
});
for(const race of [{discount_percent:10},{price_egp:600}]){
  test('Quick PATCH concurrent '+Object.keys(race)[0]+' change returns latest',async()=>{
    const result = await run(quick,{race});
    assert.equal(result.status,409,JSON.stringify(result));
    assert.equal(result.json.error,'price_changed');
    for (const [k,v] of Object.entries(race)) assert.equal(result.json.product[k],v);
    assert.equal(result.refreshed,0);
  });
}
test('Authentication and same-origin checks still precede validation',async()=>{
  noSave(await run({...full,price_egp:477},{anonymous:true}),401,'authentication_required');
  noSave(await run(quick,{origin:'https://another.invalid'}),403,'invalid_origin');
});
