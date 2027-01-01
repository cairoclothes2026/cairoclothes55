import app from "./index.js";
import {alertPath,alertSignal,retryPhoto,photoAlerts} from "./photo-alerts.js";
import {uiTiming} from "./public-telemetry.js";
import {publicBucket} from "./public-route.js";
import {validId,record,recordPhotoFailure} from "./metrics.js";
import artwork from "./silk-assets.js";

function staticArt(text,path,head,range){
  const binary=/\.(?:webp|png|ico|webm|woff2)$/.test(path);
  const type=path.endsWith('.woff2')?'font/woff2':path.endsWith('.txt')?'text/plain; charset=utf-8':
    path.endsWith('.ico')?'image/x-icon':path.endsWith('.png')?'image/png':path.endsWith('.webm')?'video/webm':binary?'image/webp':/\.m?js$/.test(path)?'text/javascript; charset=utf-8':
    path.endsWith('.css')?'text/css; charset=utf-8':'image/svg+xml; charset=utf-8';
  // One decoded film serves every visitor of this worker: it is several megabytes.
  const film=path.endsWith('.webm'),whole=film&&!head?films[path]??=Buffer.from(text,'base64'):null;
  const part=whole&&filmPart(whole,range);
  const body=head?null:part?part.body:whole??(binary?Buffer.from(text,'base64'):text);
  return new Response(body,{status:part?.status??200,headers:{
    ...(film&&{"Accept-Ranges":"bytes"}),...(part&&{"Content-Range":part.range}),
    "Content-Type":type,
    "X-Content-Type-Options":"nosniff","Cache-Control":/\.(?:png|ico)$/.test(path)?"public, max-age=86400":"public, max-age=31536000, immutable",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Strict-Transport-Security":"max-age=31536000","Referrer-Policy":"strict-origin-when-cross-origin"
  }})
}
const films={};
// Browsers ask for parts of a film when they stream it or jump inside it.
function filmPart(film,range){
  const [,from,to]=/^bytes=(\d*)-(\d*)$/.exec(range||'')||[];
  if(!from&&!to||from&&to&&+to<+from)return null;
  const size=film.length,start=from?+from:Math.max(0,size-to),end=from&&to?Math.min(+to,size-1):size-1;
  if(start>=size)return {status:416,body:null,range:`bytes */${size}`};
  return {status:206,body:film.subarray(start,end+1),range:`bytes ${start}-${end}/${size}`}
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

const storefront = {
  ...app,
  async fetch(request,env,ctx){
    const start=Date.now(),path=new URL(request.url).pathname;
    if(path==="/api/ui-timing")return uiTiming(request,env);
    const read=request.method==="GET"||request.method==="HEAD";
    // A cached document can still request a retired poster from the previous
    // asset bundle. Revalidate aliases when the scene changes again.
    const frame='/images/cc-walk-frame-25.webp';
    if(read && artwork[frame] && ['/images/cc-walk-frame-24.webp','/images/cc-walk-frame-23.webp','/images/cc-walk-frame-22.webp','/images/cc-walk-frame-21.webp','/images/cc-walk-frame-17-3.webp','/images/cc-walk-frame-17-2.webp','/images/cairo-shopping-family.webp','/images/cairo-shopping-family-mobile.webp',
      '/images/cairo-shopping-hero.webp','/images/cairo-shopping-hero-framed.webp','/images/cairo-shopping-hero.png'].includes(path)){
      const response=staticArt(artwork[frame],frame,request.method==="HEAD");
      response.headers.set('Cache-Control','public, no-cache');
      return response;
    }
    // Old cached documents must still start the current film.
    if(read && ['/cc-hero-22.mjs','/cc-hero-23.mjs','/cc-hero-24.mjs'].includes(path) && artwork['/cc-hero-25.mjs']){
      const response=staticArt(artwork['/cc-hero-25.mjs'],path,request.method==="HEAD");
      response.headers.set('Cache-Control','public, no-cache');
      return response;
    }
    // Resolve previously indexed favicon paths to the same shirt mark.
    if(read && ['/cairo-clothes-shirt.png','/cairo-clothes-mark.png','/favicon.png','/icon.png','/apple-icon.png','/apple-touch-icon.png'].includes(path) && artwork['/cairo-clothes-hanger.png'])
      return staticArt(artwork['/cairo-clothes-hanger.png'],path,request.method==="HEAD");
    if(read&&Object.hasOwn(artwork,path))return staticArt(artwork[path],path,request.method==="HEAD",request.headers.has("if-range")?null:request.headers.get("range"));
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
    const publicPage=read&&publicBucket(path);
    if(path===alertPath&&request.headers.has(alertSignal)){
      const clean=new Headers(request.headers);
      clean.delete(alertSignal);
      request=new Request(request,{headers:clean});
    }
    let response;
    try{response=await app.fetch(request,env,ctx)}
    catch(error){
      if(path===alertPath)return Response.json({error:"service_unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
      if(publicPage)record(env,"page","error",start,500,0,publicPage);
      throw error;
    }
    // Only the exact authenticated route response can authorize a KV read.
    if(path===alertPath||response.headers.has(alertSignal)){
      if(path===alertPath&&request.method==="POST"&&response.status===503&&response.headers.get(alertSignal)==="recheck")
        return retryPhoto(response,env);
      return photoAlerts(response,env,path===alertPath&&request.method==="GET"&&
        response.status===200&&response.headers.get(alertSignal)==="allowed",request.url);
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
      record(env,"page",response.status>=500?"error":response.status>=400?"client_error":response.status>=300?"redirect":"ok",start,response.status,0,publicPage);
      if(response.headers.get("Content-Type")?.includes("text/html")){
        try{response.headers.append("Server-Timing","app;dur="+(Date.now()-start))}catch{}
      }
    }
    return response
  }
};
export default storefront;
