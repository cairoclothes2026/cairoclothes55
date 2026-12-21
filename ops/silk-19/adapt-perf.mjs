// Guarded transform for the 39b34ba4 build. Run once, before staging the release.
// Retain the live publication and revision lookups and the existing queue consumer.
export function adaptPerformance(mods){
  const catalog="_next/static/catalog-server-DnPhcAvs.js";
  const media="_next/static/route-DdqK9U61.js";
  const merchant="_next/static/route-Bb8oX71d.js";
  function change(source,before,after){
    if(!source||source.split(before).length!==2)throw Error("Unexpected performance baseline");
    return source.replace(before,()=>after)
  }
  let c=mods.get(catalog),m=mods.get(media);
  if(!c?.includes("catalog_cache_revision")||!c.includes("X-CC-Revision")||!c.includes("await t()===d&&await l.put(")
     ||!m?.includes("cc-published-photos-v1")||!m.includes("X-CC-Photo-Key")||!m.includes("stores!inner(status)")
     ||!m.includes("let e=await m(i);if(e instanceof Response)")||!m.includes("await i(s)?s:null")
     ||!mods.get(merchant)?.includes("e(),t.json({product:v}")||!mods.get(merchant)?.includes("e(),t.json({deleted:!0}"))
    throw Error("Expected public read guards or latest-arrivals job missing");
  // The TTL only keeps the entry: every read still obtains the live revision,
  // which includes the set of currently active scheduled coupons. Cache empty
  // results only for bounded, fixed collections, never arbitrary IDs/slugs.
  c=change(c,"public, max-age=180","public, max-age=900");
  c=change(c,"||!o.products.length||!a()","||(!o.products.length&&!['catalog:all','catalog:discovery','category:men','category:women','category:kids'].includes(e))||!a()");
  // Version belongs to the validated cache fill, never to a visitor. Avoid
  // rehashing a potentially large photo on every request. A refill always gets
  // a new opaque token, even if the storage URL was overwritten in place.
  m=change(m,"return await l(t,n)}catch{return}}async function d(e,t){",
    'const blob=await l(t,n);return blob?{blob,tag:t.headers.get("X-CC-Grid-Tag")}:void 0}catch{return}}async function d(e,t,tag){');
  m=change(m,'"X-CC-Photo-Key":e.key','"X-CC-Photo-Key":e.key,"X-CC-Grid-Tag":tag');
  m=change(m,'function h(e,r,i){return a=r,new Response(', 'function h(e,r,i,tag){return a=r,new Response(');
  m=change(m,'"Content-Type":e,"Cache-Control":f','...(tag?{ETag:tag}:{}),"Content-Type":e,"Cache-Control":f');
  m=change(m,'if(r)return h(r.type,`hit`,r);','if(r)return h(r.blob.type,`hit`,r.blob,r.tag);');
  m=change(m,'return g?(n&&await d(n,g),h(f,n?`miss`:`bypass`,g)):p(502)',
    `if(!g)return p(502);const tag=n?'W/"cc-grid-'+crypto.randomUUID()+'"':null;if(n)await d(n,g,tag);return h(f,n?'miss':'bypass',g,tag)`);
  // Refresh the public latest-arrivals notice outside the merchant request.
  // Retry a transient failure once. Never send a message to a customer's device.
  const runtime="_next/static/edge-runtime-2qlPI4YG.js";
  const refresh="function r(){if(typeof caches>`u`)return;let n=Date.now();try{e(async()=>{try{let{getPublicCatalog:e}=await import(`./catalog-server-DnPhcAvs.js`).then(e=>e.t);t(`queue`,await e(void 0,`discovery`)?`arrivals_ready`:`refresh_failed`,n)}catch{t(`queue`,`refresh_failed`,n)}})}catch{t(`queue`,`refresh_failed`,n)}}";
  const improved=refresh.replace('e(async()=>{try{','e(async()=>{for(let attempt=0;attempt<2;attempt++){try{')
    .replace('t(`queue`,await e(void 0,`discovery`)?`arrivals_ready`:`refresh_failed`,n)}catch{t(`queue`,`refresh_failed`,n)}',
      'if(await e(void 0,`discovery`)){t(`queue`,attempt?`arrivals_recovered`:`arrivals_ready`,n);return}}catch{}if(attempt===0){t(`queue`,`arrivals_retry`,n);await new Promise(done=>setTimeout(done,350))}}t(`queue`,`refresh_failed`,n)');
  if(!improved.includes('arrivals_recovered')) throw Error('Unexpected refresh job');
  mods.set(runtime,change(mods.get(runtime),refresh,improved));
  mods.set(catalog,c);
  mods.set(media,m);
  return mods
}
