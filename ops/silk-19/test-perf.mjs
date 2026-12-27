import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adaptPerformance} from './archive/adapt-perf.mjs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const file=read('./cc-release.js');
const id='11111111-2222-3333-4444-555555555555';
const root='https://cairoclothes.com';
const path='/images/cc-grid-'+id+'.jpg';
const tag='W/"cc-grid-'+id+'"', other='W/"cc-grid-22222222-2222-3333-4444-555555555555"';
const tasks=[],events=[],photos=[],calls=[];
let origin=()=>{throw Error('Unexpected origin request')};
const app={fetch(req){calls.push(req);return origin(req)}};
const record=(env,kind,status,start,code=0,bytes=0)=>events.push([kind,status,code,bytes]);
const validId=s=>s===id;
const modules = {...await import('./public-route.js'), ...await import('./photo-alerts.js')};
const worker=Function('app','record','validId','artwork', ...Object.keys(modules),file.slice(file.indexOf('function staticArt')).replace('export default storefront;', 'return storefront;'))(app,record,validId,{}, ...Object.values(modules));
const env={PHOTO_JOBS:{send:async body=>photos.push(body)}};
function request(route=path,method='GET',match=tag){
  const headers={'Authorization':'Bearer placeholder','Cookie':'demo=yes','Range':'bytes=0-1'};
  if(match)headers['If-None-Match']=match;
  return worker.fetch(new Request(root+route,{method,headers}),env,{waitUntil:p=>tasks.push(p)})
}
function picture({etag=tag,status=200,cookie=false,contentType='image/jpeg'}={}){
  return req=>new Response(req.method==='HEAD'?null:'verified',{status,headers:{
    'cache-control':'private, no-store','content-type':contentType,'content-length':'8',
    ...(etag?{etag}:{}),...(cookie?{'set-cookie':'demo=1'}:{})
  }})
}
origin=picture();
let r=await request(path+'?arg=drop','GET',null);
assert.equal(r.status,200);assert.equal(await r.text(),'verified');
assert.equal(r.headers.get('cache-control'),'private, max-age=60, must-revalidate');
assert.equal(calls[0].url,root+'/media/products/'+id);
for(const h of ['cookie','range','if-none-match','authorization'])assert.equal(calls[0].headers.get(h),null);
for(const validator of [tag,tag.slice(2),other+', '+tag,'*']){
  r=await request(path,'GET',validator);
  assert.equal(r.status,304);assert.equal(r.body,null);assert.equal(r.headers.get('content-length'),null);
  assert.equal(r.headers.get('etag'),tag);
  assert.equal(r.headers.get('cache-control'),'private, max-age=60, must-revalidate');
  assert.deepEqual(events.at(-1),['grid','revalidated',304,8]);
}
assert.equal(calls.length,5,'Each request needs a live publication check');
origin=picture({etag:other});r=await request();assert.equal(r.status,200);assert.equal(await r.text(),'verified');
for(const opts of [{etag:null},{etag:'bad'},{cookie:true},{contentType:'text/html'},{status:404},{status:503}]){
  origin=picture(opts);r=await request();
  assert.equal(r.status,opts.status||200);
  assert.equal(r.headers.get('cache-control'),'private, no-store');
}
origin=picture();r=await request(path,'HEAD');assert.equal(r.status,200);assert.equal(r.body,null);
assert.equal(r.headers.get('cache-control'),'private, no-store');
await request('/media/products/'+id);assert.equal(calls.at(-1).headers.get('cookie'),'demo=yes');
await request('/api/merchant/products');assert.equal(calls.at(-1).headers.get('authorization'),'Bearer placeholder');
for(const [method,code,available] of [['POST',201,undefined],['PATCH',200,false],['PATCH',200,true],['PATCH',409,true],['DELETE',200,undefined]]){
  origin=()=>Response.json({product:{id,images:['do-not-send'],available}},{status:code});
  r=await request('/api/merchant/products',method);assert.equal((await r.json()).product.id,id)
}
await Promise.all(tasks);
assert.deepEqual(photos,[{id},{id}]);assert.ok(events.some(e=>e[1]==='unavailable'));
assert.ok(!JSON.stringify(events).includes(id));
assert.throws(()=>adaptPerformance(new Map()),/guards/);
console.log('Passed grid revalidation, changed/unpublished photos, legacy cache, HEAD, isolated headers, guarded jobs and aggregate metrics.');
