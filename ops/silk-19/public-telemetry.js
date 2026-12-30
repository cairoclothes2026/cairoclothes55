import { validBucket } from './public-route.js';

const duration = value => /^[0-9]{1,5}$/.test(value||'') && Number(value)<=60000;

// Navigation timings ride with an existing vital, never an additional beacon.
export async function uiTiming(request,env) {
  const headers={'Cache-Control':'private, no-store'};
  const metric=request.headers.get('X-CC-Metric'), screen=request.headers.get('X-CC-Screen');
  const value=request.headers.get('X-CC-Time');
  const page=request.headers.get('X-CC-Page');
  const first=request.headers.get('X-CC-First'), end=request.headers.get('X-CC-End');
  const pair=first!==null || end!==null;
  if(request.method!=='POST' || request.headers.get('Origin')!==new URL(request.url).origin ||
    request.headers.get('Sec-Fetch-Site')==='cross-site' ||
    !['INP','LCP','CLS'].includes(metric) || !['wide','mobile'].includes(screen) ||
    (page!==null && !validBucket(page)) ||
    (pair && (!duration(first)||!duration(end)||Number(first)>Number(end))) ||
    !duration(value) || Number(request.headers.get('content-length'))>0)
    return new Response(null,{status:400,headers});
  // workerd may represent a zero-byte POST as a readable stream.
  // Accept EOF, never collect or forward the request body.
  if (request.body) {
    const reader = request.body.getReader();
    let timer;
    try {
      const empty = await Promise.race([
        reader.read().then(chunk => chunk.done),
        new Promise(resolve => { timer = setTimeout(() => resolve(false), 500); }),
      ]);
      if (!empty) return new Response(null,{status:400,headers});
    } catch {
      return new Response(null,{status:400,headers});
    } finally {
      clearTimeout(timer);
      void reader.cancel().catch(() => {});
    }
  }
  try {
    env.CC_PERF?.writeDataPoint({
      indexes:[metric],blobs:page ? [metric,screen,page] : [metric,screen],
      // CLS travels as integer thousandths to keep the header grammar strict.
      doubles:[Number(value)/(metric==='CLS'?1000:1),Number(first),Number(end)]
    });
  } catch { /* Telemetry must never interfere with a visit. */ }
  return new Response(null,{status:204,headers});
}
