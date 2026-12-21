import app from "./index.js";
import {validId,record} from "./metrics.js";
import artwork from "./silk-assets.js";

function staticArt(text,path,head){
  const photo=path.endsWith('.webp');
  const type=photo?'image/webp':path.endsWith('.mjs')?'text/javascript; charset=utf-8':
    path.endsWith('.css')?'text/css; charset=utf-8':'image/svg+xml; charset=utf-8';
  const body=head?null:photo?Uint8Array.from(atob(text),c=>c.charCodeAt(0)):text;
  return new Response(body,{headers:{
    "Content-Type":type,
    "X-Content-Type-Options":"nosniff","Cache-Control":"public, max-age=31536000, immutable",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Strict-Transport-Security":"max-age=31536000","Referrer-Policy":"strict-origin-when-cross-origin"
  }})
}
async function schedulePhoto(response,env){
  const start=Date.now();
  try{
    const {product}=await response.json();
    if(!validId(product?.id)||!product.images?.length)return;
    await env.PHOTO_JOBS.send({id:product.id});
    record(env,"producer","enqueued",start)
  }catch{record(env,"producer","send_failed",start)}
}
export default {
  ...app,
  async fetch(request,env,ctx){
    const start=Date.now(),path=new URL(request.url).pathname;
    const read=request.method==="GET"||request.method==="HEAD";
    if(read&&Object.hasOwn(artwork,path))return staticArt(artwork[path],path,request.method==="HEAD");
    // Use the same publication guard and byte cache as the detail page.
    // Each image request is anonymous, including requests from signed-in users.
    const grid=read&&/^\/images\/cc-grid-([a-f0-9-]{36})\.(?:webp|jpe?g|png)$/.exec(path);
    if(grid&&validId(grid[1])){
      const target=new URL("/media/products/"+grid[1],request.url);
      const photo=await app.fetch(new Request(target,{method:request.method,redirect:"manual",signal:request.signal}),env,ctx);
      record(env,"grid",photo.status===200?"ok":photo.status===404?"unpublished":"error",start,photo.status);
      return photo
    }
    const publicPage=read&&/^\/(?:ar|en)?\/?$|^\/(?:ar|en)\/(?:products|stores|clothes|areas|categories)(?:\/|$)/.test(path);
    let response;
    try{response=await app.fetch(request,env,ctx)}
    catch(error){if(publicPage)record(env,"page","error",start,500);throw error}
    if(path==="/api/merchant/products"&&["POST","PATCH"].includes(request.method)
       &&[200,201].includes(response.status)&&response.headers.get("Content-Type")?.includes("application/json")){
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
