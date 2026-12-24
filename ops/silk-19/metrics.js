export function record(env,kind,status,start,code=0,bytes=0){
  try{
    env.CC_PERF?.writeDataPoint({indexes:[kind],blobs:[kind,status],doubles:[Math.max(0,Date.now()-start),code,bytes]})
  }catch{}
}
export function validId(id){
  return typeof id==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
}

// Keep only the last failure per product. No image URL, shop or account data.
export async function recordPhotoFailure(env,id){
  if(!validId(id)||!env.PHOTO_ALERTS)return;
  const start=Date.now();
  try{
    await env.PHOTO_ALERTS.put(id,"1",{
      expirationTtl:604800,metadata:{failedAt:new Date(start).toISOString()}
    });
  }catch{
    // Diagnostics must never override a confirmed product save or queue retry.
    record(env,"photo-alerts","write_failed",start);
  }
}
