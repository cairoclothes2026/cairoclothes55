import app from "./index.js";
import {validId,record,recordPhotoFailure} from "./metrics.js";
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
  let id;
  try{
    const {product}=await response.json();
    if(!validId(product?.id)){record(env,"producer","invalid_response",start);return}
    if(!Array.isArray(product.images)||!product.images.length){record(env,"producer","no_image",start);return}
    // Preserve older save payloads where availability was not serialized.
    // The next successful edit turning availability back on re-enqueues the image.
    if(product.available===false){record(env,"producer","unavailable",start);return}
    id=product.id;
    await env.PHOTO_JOBS.send({id});
    record(env,"producer","enqueued",start)
  }catch{
    record(env,"producer","send_failed",start);
    if(id)await recordPhotoFailure(env,id);
  }
}

const alertPath="/api/admin/photo-alerts", alertSignal="x-cc-photo-alerts";
async function retryPhoto(response,env){
  const headers=new Headers({"Cache-Control":"private, no-store"});
  for(const cookie of response.headers.getSetCookie?.()??[])headers.append("Set-Cookie",cookie);
  const result=(status,error)=>Response.json(error?{error}:{queued:true},{status,headers});
  const start=Date.now();
  try{
    const {productId:id,failedAt}=await response.json();
    if(!validId(id)||typeof failedAt!=="string"||!Number.isFinite(Date.parse(failedAt)))
      return result(400,"invalid_request");
    const failure=await env.PHOTO_ALERTS.getWithMetadata(id);
    if(failure?.metadata?.failedAt!==failedAt)return result(409,"alert_changed");
    // A retry only checks published images. It cannot write product records
    // or issue storage deletions. The same alert is throttled for five minutes.
    const key="z:retry:"+id;
    if(await env.PHOTO_ALERTS.get(key))return result(429,"retry_later");
    await env.PHOTO_ALERTS.put(key,"1",{expirationTtl:300});
    await env.PHOTO_JOBS.send({id,gallery:true});
    record(env,"photo-alerts","recheck_queued",start);
    return result(202);
  }catch{
    record(env,"photo-alerts","recheck_failed",start);
    return result(503,"service_unavailable");
  }
}
async function photoAlerts(response,env,allowed){
  const headers=new Headers(response.headers);
  headers.delete(alertSignal);
  headers.set("Cache-Control","private, no-store");
  if(!allowed)return new Response(response.body,{status:response.status,headers});

  // The body changes, so validators and encoding of the empty placeholder
  // cannot be reused. Keep session refresh cookies from the authenticated route.
  response.body?.cancel().catch(()=>{});
  for(const field of ["Content-Length","Content-Encoding","ETag","Content-Range"])headers.delete(field);
  headers.set("Content-Type","application/json; charset=utf-8");
  const start=Date.now();
  try{
    const {keys}=await env.PHOTO_ALERTS.list({limit:100});
    const alerts=[];
    let lastApplication;
    for(const key of keys.slice(0,100)){
      if(key.name.startsWith("z:application:")){
        const at=key.metadata?.at;
        if(validId(key.name.slice(14)) && Number.isSafeInteger(at) && at>Date.now()-86400000 &&
           at<=Date.now()+60000 && (!lastApplication||at>lastApplication)) lastApplication=at;
        continue;
      }
      const failedAt=key.metadata?.failedAt;
      const cleanup=key.name.startsWith("cleanup:");
      const productId=cleanup?key.name.slice(8):key.name;
      if(!validId(productId)||typeof failedAt!=="string"||
         !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(failedAt)||!Number.isFinite(Date.parse(failedAt)))continue;
      alerts.push({productId,failedAt,...(cleanup?{cleanup:true}:{})});
    }
    alerts.sort((a,b)=>Date.parse(b.failedAt)-Date.parse(a.failedAt));
    return Response.json({alerts,lastApplication},{headers});
  }catch{
    record(env,"photo-alerts","read_failed",start);
    return Response.json({error:"service_unavailable"},{status:503,headers});
  }
}

function gridResponse(request,photo,env,start){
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
  record(env,"grid",state,start,photo.status,photo.status===200?bytes:0);
  return photo
}
// No identifiers, URLs, arbitrary labels or bodies enter the metrics dataset.
function uiTiming(request,env){
  const headers={"Cache-Control":"private, no-store"};
  const metric=request.headers.get("X-CC-Metric"),screen=request.headers.get("X-CC-Screen");
  const duration=request.headers.get("X-CC-Time");
  if(request.method!=="POST" || request.headers.get("Origin")!==new URL(request.url).origin ||
    request.headers.get("Sec-Fetch-Site")==="cross-site" ||
    !["INP","LCP"].includes(metric) || !["wide","mobile"].includes(screen) ||
    !/^[0-9]{1,5}$/.test(duration||"") || Number(duration)>60000 || Number(request.headers.get("content-length"))>0)
    return new Response(null,{status:400,headers});
  try{
    env.CC_PERF?.writeDataPoint({indexes:[metric],blobs:[metric,screen],doubles:[Number(duration),0,0]});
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
    await env.PHOTO_JOBS.send({kind:"store-application",id:application.id,at:start});
    record(env,"notification","queued",start);
  }catch{record(env,"notification","failed",start)}
}

export default {
  ...app,
  async fetch(request,env,ctx){
    const start=Date.now(),path=new URL(request.url).pathname;
    if(path==="/api/ui-timing")return uiTiming(request,env);
    const read=request.method==="GET"||request.method==="HEAD";
    // A cached document can still request a retired poster from the previous
    // asset bundle. Revalidate aliases when the scene changes again.
    const frame='/images/cc-walk-frame-17-3.webp';
    if(read && artwork[frame] && ['/images/cc-walk-frame-17-2.webp','/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp'].includes(path)){
      const response=staticArt(artwork[frame],frame,request.method==="HEAD");
      response.headers.set('Cache-Control','public, no-cache');
      return response;
    }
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
        return gridResponse(request,photo,env,start)
      }catch(error){record(env,"grid","error",start,500);throw error}
    }
    const publicPage=read&&/^\/(?:ar|en)?\/?$|^\/(?:ar|en)\/(?:products|stores|clothes|areas|categories)(?:\/|$)/.test(path);
    if(path===alertPath&&request.headers.has(alertSignal)){
      const clean=new Headers(request.headers);
      clean.delete(alertSignal);
      request=new Request(request,{headers:clean});
    }
    let response;
    try{response=await app.fetch(request,env,ctx)}
    catch(error){
      if(path===alertPath)return Response.json({error:"service_unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
      if(publicPage)record(env,"page","error",start,500);
      throw error;
    }
    // Only the exact authenticated route response can authorize a KV read.
    if(path===alertPath||response.headers.has(alertSignal)){
      if(path===alertPath&&request.method==="POST"&&response.status===503&&response.headers.get(alertSignal)==="recheck")
        return retryPhoto(response,env);
      return photoAlerts(response,env,path===alertPath&&request.method==="GET"&&
        response.status===200&&response.headers.get(alertSignal)==="allowed");
    }
    if(path==="/api/merchant/products"&&["POST","PATCH","DELETE"].includes(request.method)){
      const action=request.method==="POST"?"create":request.method==="PATCH"?"update":"delete";
      record(env,"product-write",action,start,response.status)
      const id=response.headers.get("x-cc-cleanup-failed");
      if(response.ok&&validId(id)){
        record(env,"producer","cleanup_failed",start);
        try{ctx.waitUntil(recordPhotoFailure(env,id,true))}catch{record(env,"producer","task_failed",start)}
        const headers=new Headers(response.headers);
        headers.delete("x-cc-cleanup-failed");
        response=new Response(response.body,{status:response.status,headers});
      }
    }
    if(path==="/api/stores"&&request.method==="POST"&&response.status===201&&response.headers.get("Content-Type")?.includes("application/json")){
      try{ctx.waitUntil(scheduleApplication(response.clone(),env))}catch{record(env,"notification","failed",start)}
    }
    if(path==="/api/merchant/products" && ((request.method==="POST"&&response.status===201)||(request.method==="PATCH"&&response.status===200))
       &&response.headers.get("x-cc-photo-job")!=="skip"&&response.headers.get("Content-Type")?.includes("application/json")){
      try{ctx.waitUntil(schedulePhoto(response.clone(),env))}catch{record(env,"producer","task_failed",start)}
    }
    if(publicPage){
      record(env,"page",response.status>=500?"error":response.status>=400?"client_error":response.status>=300?"redirect":"ok",start,response.status);
      if(response.headers.get("Content-Type")?.includes("text/html")){
        try{response.headers.append("Server-Timing","app;dur="+(Date.now()-start))}catch{}
      }
    }
    return response
  }
};
