// Exercise the exact release payload, with all outbound traffic intercepted.
// Run after prepare-source.mjs. No live API, account session or remote load.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';

const dir=resolve('.cloudflare/output/v0/workers/default/prepared');
const image=readFileSync('public/cc-family-17.webp');
const shop='10000000-0000-4000-8000-000000000001';
const stores=[{id:shop,slug:'cairo-shop',name_en:'Cairo Shop',name_ar:'محل القاهرة',
  area_id:'test',address_ar:'القاهرة',address_en:'Cairo',whatsapp:'+201012345678',status:'active'}];
const rows=Array.from({length:18},(_,i)=>{
  const id='20000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
  return {id,store_id:shop,category:['men','women','kids'][i%3],name_ar:'قميص صيفي',name_en:'Summer shirt',
    active:true,available:true,price_egp:250,sizes:['S','M'],updated_at:'2026-12-20T12:00:00Z',
    images:['https://njngevsrmxecrpwfhzdx.supabase.co/storage/v1/object/public/product-images/'+shop+'/'+id+'.webp']};
});
const fixture={rows,stores,areas:[{id:'test',name_ar:'القاهرة',name_en:'Cairo'}],total:18,
  cursor:null,badges:[],sizes:['M','S'],categories:['men','women','kids'],publishedAreas:['test']};
const modules=JSON.parse(readFileSync(process.env.CC_OFFLINE_MODULES||resolve(dir,'modules.json'),'utf8'));
const entry='cc-entry-19.js';
let queries=0;
const mf=new Miniflare(convertV4MiniflareOptions({
  cf:false,modulesRoot:dir,host:'127.0.0.1',port:0,
  modules:[entry,...Object.keys(modules).filter(k=>k!==entry)].map(k=>({type:'ESModule',path:resolve(dir,k),contents:modules[k]})),
  compatibilityDate:'2026-11-05',compatibilityFlags:['nodejs_compat'],
  kvNamespaces:['PHOTO_ALERTS'],queueProducers:{PHOTO_JOBS:'local-photos'},
  serviceBindings:{ASSETS:()=>new Response(null,{status:404})},
  outboundService:req=>{
    const p=new URL(req.url).pathname;
    if(p.endsWith('catalog_cache_revision')||p.endsWith('cc_scope_revision'))return Response.json('a'.repeat(32));
    if(p.endsWith('cc_discovery_page')){queries++;return Response.json(fixture)}
    if(p.endsWith('/products'))return Response.json([{...rows[0],stores:{...stores[0],areas:fixture.areas[0]}}]);
    if(p.startsWith('/storage/'))return new Response(image,{headers:{'Content-Type':'image/webp'}});
    return Response.json([]);
  }
}));
async function visit(path){
  const t=performance.now();
  const r=await mf.dispatchFetch('https://cairoclothes.com'+path,{headers:{'Sec-Fetch-Site':'same-origin'},redirect:'manual'});
  const html=await r.text();
  assert.equal(r.status,200,path);
  assert.ok(html.includes(path==='/en'?'lang="en"':'lang="ar"'),'Unexpected locale');
  assert.ok(html.includes('cc-card-media') && html.includes('Summer shirt') && html.includes('قميص صيفي'),'Missing fixture cards');
  return Math.round(performance.now()-t);
}
try{
  await visit('/');
  await visit('/en');
  if(process.argv.includes('--serve')){
    console.log('READY '+await mf.ready);
    await new Promise(done=>{process.once('SIGTERM',done); process.once('SIGINT',done)});
  }else if(process.argv.includes('--load')){
    for(const [width,total] of [[5,100],[20,300],[40,600]]){
      const timings=[];
      for(let i=0;i<total;i+=width)timings.push(...await Promise.all(Array.from({length:width},(_,j)=>visit(j%2?'/en':'/'))));
      timings.sort((a,b)=>a-b);
      console.log({width,total,p95_ms:timings[Math.ceil(total*.95)-1],queries});
    }
  }else console.log('PASS Arabic and English storefront checks');
}finally{await mf.dispose()}
