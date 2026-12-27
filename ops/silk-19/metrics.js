// Bounded, aggregate operational alerts local to this Worker isolate. Only
// known server-side operations count. Never accept a client-supplied label.
const incidents = new Map();
function monitor(kind, status, code) {
  if (!['page', 'catalog', 'grid', 'product-write', 'photo-alerts', 'notification'].includes(kind)) return;
  if (code < 500 && !['read_failed', 'write_failed', 'failed'].includes(status)) return;
  const now = Date.now();
  let window = incidents.get(kind);
  if (window?.mutedUntil > now) return;
  if (!window || now - window.start >= 60000) {
    window = { start: now, errors: 0 };
    incidents.set(kind, window);
  }
  if (++window.errors === 5) {
    window.mutedUntil = now + 300000;
    console.error({ event: 'repeated_service_failures', operation: kind, errors: window.errors, windowSeconds: 60 });
    return now;
  }
}

export function record(env,kind,status,start,code=0,bytes=0,ctx){
  try{
    const at = monitor(kind, status, code);
    if (at && ctx?.waitUntil && env.PHOTO_ALERTS?.put) {
      // One short-lived dashboard notice per fixed operation, with no URLs or IDs.
      ctx.waitUntil(Promise.resolve().then(() => env.PHOTO_ALERTS.put('!incident:' + kind, '1', {
        expirationTtl: 3600, metadata: { at }
      })).catch(() => console.error({event:'notice_unavailable'})));
    }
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
