import {validId,record,recordPhotoFailure,recordDelivery} from "./metrics.js";
// Cloudflare counts the first delivery as attempt 1. Keep in sync with queue.json.
const finalAttempt = 1 + 3;

async function checkRelease(env){
  // Only a private check-release message starts these anonymous, fixed-origin GETs.
  const header="/cc-header-17.css?v=2",styles="/cc-interface-17.css?v=6",tools="/cc-interface-17.mjs?v=6";
  const hero="/cc-hero-17.mjs?v=4",scene="/cc-scene-17.mjs?v=4",strip="/cc-strip-17.css?v=4";
  const nav="/cc-nav-17.mjs?v=6",price="/cc-price-19.mjs";
  const layout=[header,styles,tools,"cc-header-ink"];
  const home=[...layout,hero,strip,"cc-strip-window"];
  const checks=[
    ["home","/",home],
    ["catalog","/ar/stores",[...layout,"cc-directory-filter"]],
    ["home-repeat","/",home],
    ["style",header,[".cc-header-ink","cc-field-left","prefers-reduced-motion"]],
    ["menu",styles,[".ccu-account",".cc-directory-filter"]],
    ["interface",tools,[nav,price]],
    ["nav",nav,["initNav","ccu-language"]],
    ["price",price,["initPrice","priceProposal"]],
    ["strip",strip,["cc-steps","cc-strip-track"]],
    ["motion",scene,["makeScene","poseAt","cycles:5"]],
    ["hero",hero,[scene.slice(1),"cc-family-17.webp","cc-shopA-17.webp","cc-shopB-17.webp","cc-floor-17.webp"]],
    ["family","/cc-family-17.webp"],
    ["street","/cc-shopA-17.webp"],
    ["street-b","/cc-shopB-17.webp"],
    ["floor","/cc-floor-17.webp"],
    ["still","/images/cc-walk-frame-17-3.webp"],
    ["logo","/cairo-signature-cream.webp"]
  ];
  for(const [kind,path,markers] of checks){
    const start=Date.now();
    try{
      const r=await env.STOREFRONT.fetch(new Request("https://cairoclothes.com"+path,{
        redirect:"manual",signal:AbortSignal.timeout(15000)
      }));
      let size=0,ok=false;
      if(markers){
        const body=await r.text();
        size=body.length;
        ok=markers.every(m=>body.includes(m));
        if(kind==="home" && r.status===200){
          // Probe only a published grid image from this release, never a test SKU.
          const photo=body.match(/\/images\/cc-grid-([a-f0-9-]{36})\.(?:webp|jpe?g|png)\b/i);
          if(photo&&validId(photo[1]))checks.push(["grid-one",photo[0]],["grid-two",photo[0]]);
        }
      }else{
        size=(await r.arrayBuffer()).byteLength;
        const type=r.headers.get("content-type")||"";
        ok=size>0&&size<=5242880&&(kind.startsWith("grid-")
          ? /^image\/(?:webp|jpeg|png)(?:;|$)/i.test(type)
          : /^image\/webp(?:;|$)/i.test(type));
      }
      record(env,"probe-"+kind,ok&&r.status===200?"ok":"mismatch",start,r.status,size);
    }catch{record(env,"probe-"+kind,"failed",start)}
  }
}
// Storage 404 for an existing public listing may be temporary after upload.
// A product hidden since it was saved must not be retried or raise an alert.
async function inspectMedia(env,id,slot=0){
  const start=Date.now();
  const path="/media/products/"+id+(slot?"?slot="+slot:"");
  const r=await env.STOREFRONT.fetch(new Request("https://cairoclothes.com"+path,{
    method:slot?"HEAD":"GET",redirect:"manual",headers:{Accept:"image/webp,image/jpeg,image/png"},
    signal:AbortSignal.timeout(15000)
  }));
  if(r.status===404){
    await r.body?.cancel();
    const missing=r.headers.get("X-CC-Photo-State")==="missing";
    record(env,"photos",missing?"missing":"unpublished",start,404);
    if(missing)throw Error("missing photo");
    return null;
  }
  if(r.status!==200||!/^image\/(?:webp|jpeg|png)(?:;|$)/i.test(r.headers.get("Content-Type")||"")){
    await r.body?.cancel();throw Error("media unavailable");
  }
  return r;
}

const consumer = {
 async queue(batch,env){
   // Keep per-class order and existing concurrency. A slow gallery must not
   // stall store notifications that have already arrived in the same batch.
   const priority=msg=>msg.body?.kind==="store-application";
   const pending=batch.messages.filter(priority);
   for(const msg of [...pending,...batch.messages.filter(msg=>!priority(msg))]){
     const start=Date.now();
     if(msg.body?.kind==="check-release"){await checkRelease(env);msg.ack();continue}
     if(msg.body?.kind==="store-application"){
       const {id,at}=msg.body;
       if(!validId(id)||!Number.isSafeInteger(at)||at>start+60000||at<=start-86400000){msg.ack();continue}
       try{
         recordDelivery(env,msg,start);
         // Reverse time orders the prefix newest-first. A late retry of an
         // older message cannot replace a newer one. Keep the original expiry.
         if(at+86400000>start+61000)
           await env.PHOTO_ALERTS.put("z:latest:"+(9999999999999-at),"1",{expiration:Math.floor(at/1000)+86400,metadata:{at}});
         record(env,"notification","delivered",start);
         msg.ack();
       }catch{
         record(env,"notification",msg.attempts>=finalAttempt?"failed":"retry",start);
         msg.retry({delaySeconds:Math.min(300,15*Math.pow(2,msg.attempts-1))});
       }
       continue;
     }
     if(msg.body?.kind){msg.ack();continue}
     const id=msg.body?.id;
     if(!validId(id)){record(env,"photos","discarded",start);msg.ack();continue}
     recordDelivery(env,msg,start);
     try{
       // A fixed, anonymous media endpoint rechecks product and store publication.
       // No signed URL, cookies, account data or image bytes travel in the queue.
       const r=await inspectMedia(env,id);
       if(!r){msg.ack();continue;}
       // Drain the response to allow the validated edge write to finish.
       let size=0;
       if(r.body){for await(const part of r.body){size+=part.byteLength;if(size>5242880)throw Error("limit")}}
       if(!size)throw Error("empty");
       // A manual recheck can also verify gallery metadata without downloading
       // every photo. Automatic jobs keep their original one-request budget.
       const count=Number(r.headers.get("X-CC-Photo-Count"));
       if(msg.body.gallery===true && Number.isInteger(count) && count>1 && count<=20){
         for(let slot=1;slot<count;slot++){
           const extra=await inspectMedia(env,id,slot);
           if(!extra)break;
           await extra.body?.cancel();
         }
         record(env,"photos","gallery_checked",start);
       }
       const state=(r.headers.get("server-timing")||"").match(/desc="(miss|hit|bypass)"/)?.[1]||"ready";
       record(env,"photos",state,start,r.status,size);msg.ack()
     }catch{
       const exhausted = msg.attempts >= finalAttempt;
       record(env,"photos",exhausted?"failed":"retry",start);
       if (exhausted) {
         // Only the validated product ID goes to restricted logs. CC_PERF stays aggregate.
         console.error({ event: "photo_job_exhausted", productId: id, attempt: msg.attempts });
       }
       // Never ack exhausted failures. The queue decides when to move them to its DLQ.
       msg.retry({delaySeconds:Math.min(300,15*Math.pow(2,msg.attempts-1))});
       if(exhausted)await recordPhotoFailure(env,id);
     }
   }
 }
};

export default consumer;
