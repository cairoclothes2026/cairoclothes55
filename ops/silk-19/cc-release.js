import app from "./index.js";
import {validId,record} from "./metrics.js";
import * as handoff from "./photo-handoff.js";
import artwork from "./silk-assets.js";

function staticArt(text,path,head){
  const photo=/\.(?:webp|png|ico)$/.test(path);
  const type=path.endsWith('.ico')?'image/x-icon':path.endsWith('.png')?'image/png':photo?'image/webp':/\.m?js$/.test(path)?'text/javascript; charset=utf-8':
    path.endsWith('.css')?'text/css; charset=utf-8':'image/svg+xml; charset=utf-8';
  const body=head?null:photo?Uint8Array.from(atob(text),c=>c.charCodeAt(0)):text;
  return new Response(body,{headers:{
    "Content-Type":type,
    "X-Content-Type-Options":"nosniff","Cache-Control":/\.(?:png|ico)$/.test(path)?"public, max-age=86400":"public, max-age=31536000, immutable",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Strict-Transport-Security":"max-age=31536000","Referrer-Policy":"strict-origin-when-cross-origin"
  }})
}
async function schedulePhoto(response,env){
  const start=Date.now();
  try{
    const {product}=await response.json();
    if(!validId(product?.id)||!Array.isArray(product.images)||!product.images.length)return;
    // Preserve older save payloads where availability was not serialized.
    // The next successful edit turning availability back on re-enqueues the image.
    if(product.available===false){record(env,"producer","unavailable",start);return}
    await handoff.enqueuePhoto(env,product.id);
  }catch{
    record(env,"producer","task_failed",start);
    console.error({event:"photo_task_failed"});
  }
}

const alertPath="/api/admin/photo-alerts", alertSignal="x-cc-photo-alerts";
async function photoAlerts(response,env,allowed,retry){
  const headers=new Headers(response.headers);
  headers.delete(alertSignal);
  headers.set("Cache-Control","private, no-store");
  if(!allowed&&!retry)return new Response(response.body,{status:response.status,headers});

  // The body changes, so validators and encoding of the empty placeholder
  // cannot be reused. Keep session refresh cookies from the authenticated route.
  response.body?.cancel().catch(()=>{});
  for(const field of ["Content-Length","Content-Encoding","ETag","Content-Range"])headers.delete(field);
  headers.set("Content-Type","application/json; charset=utf-8");
  const start=Date.now();
  try{
    if(retry)return await handoff.retryPhotos(env,headers);
    const batch=await env.PHOTO_ALERTS.list({limit:100});
    const keys=batch.keys.slice(0,100);
    // Application keys sort after photo alerts. Do not miss them during a backlog.
    if(batch.list_complete===false && !keys.some(key=>key.name.startsWith("z:application:"))){
      try{
        const more=await env.PHOTO_ALERTS.list({prefix:"z:application:",limit:100});
        keys.push(...more.keys.slice(0,100).filter(key=>key.name.startsWith("z:application:")));
      }catch{record(env,"notification","read_failed",start)}
    }
    const alerts=[];
    let lastApplication,incident;
    for(const key of keys){
      if(/^!incident:(page|catalog|grid|product-write)$/.test(key.name)){
        const at=key.metadata?.at;
        if(Number.isSafeInteger(at) && at>Date.now()-3600000 && at<=Date.now()+60000 && (!incident||at>incident.at))
          incident={at,kind:key.name.slice(10)};
        continue;
      }
      const pending=handoff.pendingPhoto(key.name);
      if(pending){alerts.push(pending);continue}
      if(key.name.startsWith("z:application:")){
        const at=key.metadata?.at;
        if(validId(key.name.slice(14)) && Number.isSafeInteger(at) && at>Date.now()-86400000 &&
           at<=Date.now()+60000 && (!lastApplication||at>lastApplication)) lastApplication=at;
        continue;
      }
      const failedAt=key.metadata?.failedAt;
      if(!validId(key.name)||typeof failedAt!=="string"||
         !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(failedAt)||!Number.isFinite(Date.parse(failedAt)))continue;
      alerts.push({productId:key.name,failedAt});
    }
    alerts.sort((a,b)=>Date.parse(b.failedAt)-Date.parse(a.failedAt));
    return Response.json({alerts,lastApplication,incident},{headers});
  }catch{
    record(env,"photo-alerts","read_failed",start);
    return Response.json({error:"service_unavailable"},{status:503,headers});
  }
}

function gridResponse(request,photo,env,start,ctx){
  const tag=photo.headers.get("etag");
  const size=Number(photo.headers.get("content-length"));
  const bytes=request.method==="GET"&&Number.isSafeInteger(size)&&size>0&&size<=5242880?size:0;
  const state=photo.status===200?"ok":photo.status===404?"unpublished":"error";
  // A client validator is consulted only after the anonymous media route has
  // verified publication, current image, format and body for this very request.
  if(request.method==="GET"&&photo.status===200&&photo.body&&!photo.headers.has("set-cookie")
     &&/^image\/(?:jpeg|webp|png)(?:;|$)/i.test(photo.headers.get("content-type")||"")
     &&/^W\/"cc-grid-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"$/.test(tag||"")){
    const headers=new Headers(photo.headers);
    // A browser can reuse this grid image for up to one minute after a change.
    // Shared caches must not serve it. Expired copies need a new publication check.
    headers.set("Cache-Control","private, max-age=60, must-revalidate");
    const candidate=request.headers.get("if-none-match")||"";
    const match=candidate.trim()==="*"||candidate.split(",").some(s=>s.trim().replace(/^W\//,"")===tag.slice(2));
    if(match){
      photo.body.cancel().catch(()=>{});
      headers.delete("Content-Length");
      headers.delete("Content-Encoding");
      record(env,"grid","revalidated",start,304,bytes);
      return new Response(null,{status:304,headers})
    }
    record(env,"grid",state,start,200,bytes);
    return new Response(photo.body,{status:200,headers})
  }
  record(env,"grid",state,start,photo.status,photo.status===200?bytes:0,ctx);
  return photo
}
// No identifiers, URLs, arbitrary labels or bodies enter the metrics dataset.
function uiTiming(request,env){
  const headers={"Cache-Control":"private, no-store"};
  const metric=request.headers.get("X-CC-Metric"),screen=request.headers.get("X-CC-Screen");
  const duration=request.headers.get("X-CC-Time");
  if(request.method!=="POST" || request.headers.get("Origin")!==new URL(request.url).origin ||
    request.headers.get("Sec-Fetch-Site")==="cross-site" ||
    !["INP","LCP","CLS"].includes(metric) || !["wide","mobile"].includes(screen) ||
    !/^[0-9]{1,5}$/.test(duration||"") || Number(duration)>60000 || Number(request.headers.get("content-length"))>0)
    return new Response(null,{status:400,headers});
  try{
    env.CC_PERF?.writeDataPoint({indexes:[metric],blobs:[metric,screen],doubles:[Number(duration)/(metric==="CLS"?1000:1),0,0]});
  }catch{}
  return new Response(null,{status:204,headers});
}

// Publish from a confirmed create only. The consumer first stores a short-lived,
// private dashboard notification. No contact details leave the application.
async function scheduleApplication(response,env){
  const start=Date.now();
  try{
    const {application}=await response.json();
    if(application?.status!=="pending" || !validId(application.id))return;
    try{
      await env.PHOTO_JOBS.send({kind:"store-application",id:application.id,at:start});
      record(env,"notification","queued",start);
    }catch{
      // The same key and expiry as the consumer make uncertain delivery harmless.
      await env.PHOTO_ALERTS.put("z:application:"+application.id,"1",{
        expiration:Math.floor(start/1000)+86400,metadata:{at:start}
      });
      record(env,"notification","fallback",start);
    }
  }catch{record(env,"notification","failed",start)}
}

export default {
  ...app,
  async fetch(request,env,ctx){
    const start=Date.now(),path=new URL(request.url).pathname;
    if(path==="/api/ui-timing")return uiTiming(request,env);
    const read=request.method==="GET"||request.method==="HEAD";
    // A cached document can still request a retired poster from the previous
    // asset bundle. Serve the current scene's first frame on either old URL.
    const frame='/images/cc-walk-frame-17-2.webp';
    if(read && artwork[frame] && ['/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp'].includes(path))
      return staticArt(artwork[frame],frame,request.method==="HEAD");
    // Resolve previously indexed favicon paths to the same shirt mark.
    if(read && ['/cairo-clothes-shirt.png','/cairo-clothes-mark.png','/favicon.png','/icon.png','/apple-icon.png','/apple-touch-icon.png'].includes(path) && artwork['/cairo-clothes-hanger.png'])
      return staticArt(artwork['/cairo-clothes-hanger.png'],path,request.method==="HEAD");
    if(read&&Object.hasOwn(artwork,path))return staticArt(artwork[path],path,request.method==="HEAD");
    // Use the same publication guard and byte cache as the detail page.
    // Each image request is anonymous, including requests from signed-in users.
    const grid=read&&/^\/images\/cc-grid-([a-f0-9-]{36})\.(?:webp|jpe?g|png)$/.exec(path);
    if(grid&&validId(grid[1])){
      const target=new URL("/media/products/"+grid[1],request.url);
      try{
        const photo=await app.fetch(new Request(target,{method:request.method,redirect:"manual",signal:request.signal}),env,ctx);
        return gridResponse(request,photo,env,start,ctx)
      }catch(error){record(env,"grid","error",start,500,0,ctx);throw error}
    }
    const publicPage=read&&/^\/(?:ar|en)?\/?$|^\/(?:ar|en)\/(?:products|stores|men|women|kids|locations|online-stores)(?:\/|$)/.test(path);
    const productWrite=path==="/api/merchant/products"&&["POST","PATCH","DELETE"].includes(request.method);
    const catalog=path==="/api/catalog/page"&&request.method==="POST";
    if(path===alertPath&&request.headers.has(alertSignal)){
      const clean=new Headers(request.headers);
      clean.delete(alertSignal);
      request=new Request(request,{headers:clean});
    }
    let response;
    try{response=await app.fetch(request,env,ctx)}
    catch(error){
      if(path===alertPath)return Response.json({error:"service_unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
      if(publicPage)record(env,"page","error",start,500,0,ctx);
      if(productWrite||catalog)record(env,catalog?"catalog":"product-write","error",start,503,0,ctx);
      throw error;
    }
    // Distinct route markers for a read and an explicit authenticated retry.
    if(path===alertPath||response.headers.has(alertSignal)){
      const signal=response.headers.get(alertSignal);
      return photoAlerts(response,env,
        path===alertPath&&request.method==="GET"&&response.status===200&&signal==="allowed",
        path===alertPath&&request.method==="POST"&&response.status===204&&signal==="retry"&&
          request.headers.get("Origin")===new URL(request.url).origin);
    }
    if(catalog)record(env,"catalog",response.status>=500?"error":response.status>=400?"client_error":"ok",start,response.status,0,ctx);
    if(path==="/api/stores"&&request.method==="POST"&&response.status===201&&response.headers.get("Content-Type")?.includes("application/json")){
      try{ctx.waitUntil(scheduleApplication(response.clone(),env))}catch{record(env,"notification","failed",start)}
    }
    if(path==="/api/merchant/products" && ((request.method==="POST"&&response.status===201)||(request.method==="PATCH"&&response.status===200))
       &&response.headers.get("x-cc-photo-job")!=="skip"&&response.headers.get("Content-Type")?.includes("application/json")){
      // Await the bounded durable handoff and keep the same promise alive on disconnect.
      try{
        const task=schedulePhoto(response.clone(),env);
        try{ctx?.waitUntil?.(task)}catch{}
        await task;
      }catch{record(env,"producer","task_failed",start)}
    }
    // The merchant waits for the bounded queue handoff, so include it in write latency.
    if(productWrite){
      const action=request.method==="POST"?"create":request.method==="PATCH"?"update":"delete";
      record(env,"product-write",action,start,response.status,0,ctx);
    }
    if(publicPage){
      record(env,"page",response.status>=500?"error":response.status>=400?"client_error":response.status>=300?"redirect":"ok",start,response.status,0,ctx);
      if(response.headers.get("Content-Type")?.includes("text/html")){
        try{response.headers.append("Server-Timing","app;dur="+(Date.now()-start))}catch{}
      }
    }
    return response
  }
};
