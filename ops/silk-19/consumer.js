import {validId,record} from "./metrics.js";
async function checkRelease(env){
  // Triggered only from the private queue. No user-supplied paths or credentials.
  const checks=[
    ["style","/cc-header-16.css",[".wordmark-player","cc-field-left","71.5%","prefers-reduced-motion"]],
    ["motion","/cc-scene-15.mjs",["makeScene","poseAt","cycles:5"]],
    ["hero","/cc-hero-15.mjs",["cc-family-15.webp","cc-street-15.webp","cc-scene-15.mjs"]],
    ["menu","/cc-interface-16.css",["cc15-rise",".625s","a.ccu-language"]],
    ["nav","/cc-nav-16.mjs",["initNav","960","ccu-language","other.hreflang","English"]],
    ["interface","/cc-interface-16.mjs",["cc-nav-16.mjs","cc-price-13.mjs"]],
    ["family","/cc-family-15.webp",[]],
    ["street","/cc-street-15.webp",[]],
    ["still","/cc-silk-19a-still.svg",["<path","rotate(180"]],
    ["home","/",["cc-header-16.css","cc-interface-16.css","wordmark-player","cc-mobile-brand","cc-hero-15.mjs","/images/cc-grid-"]],
    ["catalog","/ar/stores",["cc-header-16.css","cc-interface-16.css","wordmark-player","/images/cc-grid-"]],
    ["home-repeat","/",["cc-header-16.css","cc-interface-16.css","wordmark-player","cc-mobile-brand","cc-hero-15.mjs","/images/cc-grid-"]],
    ["logo","/cairo-signature-cream.webp",[]],
    ["grid-one","/images/cc-grid-ff16602e-9005-4fdd-87be-c77cf88fb256.jpg",[]],
    ["grid-two","/images/cc-grid-ff16602e-9005-4fdd-87be-c77cf88fb256.jpg",[]]
  ];
  for(const [kind,path,markers] of checks){
    const start=Date.now();
    try{
      const r=await env.STOREFRONT.fetch(new Request("https://cairoclothes.com"+path,{
        redirect:"manual",headers:{Accept:path.endsWith(".webp")?"image/webp":path.includes(".")?"*/*":"text/html"},signal:AbortSignal.timeout(15000)
      }));
      let ok=false,size=0;
      if(kind==="grid-one"||kind==="grid-two"){
        size=(await r.arrayBuffer()).byteLength;
        ok=r.headers.get("content-type")?.startsWith("image/")&&size>0&&size<=5242880;
      }else if(kind==="logo"||kind==="family"||kind==="street"){
        size=(await r.arrayBuffer()).byteLength;
        ok=r.headers.get("content-type")?.includes("image/webp")&&size>3000;
      }else{
        const body=await r.text();
        size=body.length;
        ok=markers.every(m=>body.includes(m))&&(kind!=="still"||!body.includes("<animate"));
      }
      record(env,"probe-"+kind,ok&&r.status===200?"ok":"mismatch",start,r.status,size)
    }catch{record(env,"probe-"+kind,"failed",start)}
  }
}
export default {
 async queue(batch,env){
   for(const msg of batch.messages){
     const start=Date.now();
     if(msg.body?.kind==="check-release"){await checkRelease(env);msg.ack();continue}
     const id=msg.body?.id;
     if(!validId(id)){record(env,"photos","discarded",start);msg.ack();continue}
     try{
       // A fixed, anonymous media endpoint rechecks product and store publication.
       // No signed URL, cookies, account data or image bytes travel in the queue.
       const r=await env.STOREFRONT.fetch(new Request("https://cairoclothes.com/media/products/"+id,{
         redirect:"manual",headers:{Accept:"image/webp,image/jpeg,image/png"},signal:AbortSignal.timeout(15000)
       }));
       if(r.status===404){
         await r.body?.cancel();record(env,"photos","unpublished",start,404);msg.ack();continue
       }
       if(r.status!==200||!/^image\/(?:webp|jpeg|png)(?:;|$)/i.test(r.headers.get("Content-Type")||"")){
         await r.body?.cancel();throw Error("media unavailable")
       }
       // Drain the response to allow the validated edge write to finish.
       let size=0;
       if(r.body){for await(const part of r.body){size+=part.byteLength;if(size>5242880)throw Error("limit")}}
       if(!size)throw Error("empty");
       const state=(r.headers.get("server-timing")||"").match(/desc="(miss|hit|bypass)"/)?.[1]||"ready";
       record(env,"photos",state,start,r.status,size);msg.ack()
     }catch{
       record(env,"photos",msg.attempts>=4?"failed":"retry",start);
       msg.retry({delaySeconds:Math.min(300,15*Math.pow(2,msg.attempts-1))})
     }
   }
 }
};
