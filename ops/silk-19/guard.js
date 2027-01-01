import { privateAsset } from './private-asset.js';

// Mirror proxy.ts at the edge so responses returned before the app still follow
// the same policy. Authentication and membership checks remain in the handlers.
const api = /^\/(?:ar\/|en\/)?api(?:\/|$)/i;
const privatePage = /^\/(?:ar\/|en\/)?(?:account|admin|auth|favorites|forgot-password|join-store|login|register|reset-password|store-dashboard|merchant|subscriptions|unsubscribe)(?:\/|$)/i;
// These site integrations are not live. Do not enable callbacks until the
// selected provider's signature, event id and account checks are implemented.
const reserved = /^\/(?:ar\/|en\/)?api\/(?:payments?|checkout|webhooks?(?:\/payments?)?|billing|ai|agents?|mcp)(?:\/|$)/i;
const safe = new Set(['GET', 'HEAD', 'OPTIONS']);
const publicErrors = new Set([
  'applications_unavailable', 'review_failed', 'membership_unavailable',
  'store_unavailable', 'stores_unavailable', 'products_unavailable',
  'image_upload_failed', 'location_not_saved',
  'account_type_unavailable', 'area_unavailable', 'address_not_saved', 'service_unavailable',
  // Deletion can stop partway. Each page needs the exact code to offer the next step.
  'cleanup_interrupted', 'deletion_unavailable', 'permanent_delete_failed', 'permanent_delete_retry',
  'shopper_update_failed', 'shoppers_unavailable'
]);
const fallback = {
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()'
};
const privateCache = 'private, no-store';

export function guardRequest(request) {
  const { pathname, origin } = new URL(request.url);
  // Public assets must never include the retired credits file, backup folders
  // or database exports. Keep this check ahead of the static asset handler.
  let assetPath;
  try { assetPath = decodeURIComponent(pathname); } catch { assetPath = pathname; }
  if (privateAsset(assetPath)) {
    return new Response(null, {status:404, headers:{'Cache-Control':privateCache, 'X-Robots-Tag':'noindex'}});
  }
  if (!api.test(pathname)) return null;
  const { method, headers } = request;
  const reject = (status, error) => new Response(method === 'HEAD' ? null : JSON.stringify({error}), {
    status, headers: { 'Cache-Control': privateCache, 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' }
  });
  if (reserved.test(pathname)) return reject(404, 'not_found');
  if (safe.has(method)) return null;
  if (headers.get('Origin') !== origin || headers.get('Sec-Fetch-Site') === 'cross-site') {
    return reject(403, 'invalid_origin');
  }
  const type = headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (type === 'application/json') return null;
  if (type === 'multipart/form-data' && (method === 'POST' || method === 'PATCH') &&
      /^\/api\/merchant\/products\/?$/.test(pathname)) return null;
  return reject(415, 'unsupported_media_type');
}

// Only error responses pass through this bounded decoder. Never buffer normal
// pages, RSC streams, images or uploads. Unrecognized messages stay internal.
async function businessError(response) {
  const generic = 'service_unavailable';
  if (!response.body) return generic;
  const type = response.headers.get('Content-Type') || '';
  if (!/^application\/json(?:;|$)/i.test(type) || response.headers.has('Content-Encoding') ||
      Number(response.headers.get('Content-Length')) > 4096) {
    response.body.cancel().catch(() => {});
    return generic;
  }
  const reader = response.body.getReader();
  try {
    const bytes = new Uint8Array(4096);
    let offset = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value.byteLength > bytes.length - offset) {
        reader.cancel().catch(() => {});
        return generic;
      }
      bytes.set(part.value, offset);
      offset += part.value.byteLength;
    }
    const code = JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)))?.error;
    return publicErrors.has(code) ? code : generic;
  } catch {
    return generic;
  } finally {
    reader.releaseLock();
  }
}

export async function guardResponse(request, response) {
  if (response.status < 200 || response.webSocket) return response;
  const { pathname, protocol } = new URL(request.url);
  const isAPI = api.test(pathname);
  const redact = isAPI && response.status >= 500;
  if (!isAPI && response.status >= 500) {
    response.body?.cancel().catch(() => {});
    const isArabic = !/^\/en(?:\/|$)/.test(pathname);
    const text = isArabic ? "الخدمة غير متاحة مؤقتًا. حاول مرة أخرى بعد قليل." : "Service temporarily unavailable. Please try again.";
    const retry = response.headers.get("Retry-After");
    const headers = { "Content-Type":"text/plain; charset=utf-8", "Cache-Control":privateCache };
    if (retry && /^\d{1,6}$/.test(retry)) headers["Retry-After"] = retry;
    response = new Response(request.method === 'HEAD' ? null : text, {status:response.status,headers});
  }
  const headers = new Headers(response.headers);
  let body = response.body;
  if (redact) {
    const error = await businessError(response);
    body = request.method === 'HEAD' ? null : JSON.stringify({error});
    for (const key of ['Content-Length','Content-Encoding','Content-Disposition','ETag','Content-Range','Location','Server-Timing']) {
      headers.delete(key);
    }
    headers.set('Content-Type', 'application/json');
  }
  for (const [key,value] of Object.entries(fallback)) {
    if (!headers.has(key)) headers.set(key,value);
  }
  // A separate policy intersects the app's existing policy. This only blocks
  // HTML handler attributes and leaves framework script elements unchanged.
  if (/^text\/html(?:;|$)/i.test(headers.get('Content-Type') || '')) {
    headers.append('Content-Security-Policy', "script-src-attr 'none'");
  }
  if (protocol === 'https:' && !headers.has('Strict-Transport-Security')) {
    headers.set('Strict-Transport-Security','max-age=31536000');
  }
  if (privatePage.test(pathname) || isAPI) {
    headers.set('Referrer-Policy', 'no-referrer');
    // Include redirects and non-HTML responses in the indexing policy.
    // Pricing and the public merchant introduction retain their page metadata.
    if (!/^\/(?:ar\/|en\/)?(?:subscriptions|join-store)\/?$/i.test(pathname)) {
      headers.set('X-Robots-Tag', 'noindex, noarchive');
    }
  }
  if (response.status>=500 || isAPI || privatePage.test(pathname) || headers.has('Set-Cookie') || request.headers.has('Authorization')) {
    headers.set('Cache-Control', privateCache);
    for (const key of ['CDN-Cache-Control','Cloudflare-CDN-Cache-Control','Surrogate-Control']) headers.delete(key);
  }
  headers.delete('X-Powered-By');
  return new Response(body, { status:response.status, statusText:redact ? '' : response.statusText, headers });
}

// Separate isolate-local budgets for public traffic. Do not keep IPs
// or request objects, or ever suppress a save when diagnostics are busy.
function optionalBudget(limit) {
  let until = 0, count = 0;
  return now => {
    if (now >= until) { until = now + 1000; count = 0; }
    return ++count <= limit;
  };
}

function reportFailure(env, path, code, started) {
  const group = /^\/api\/(account|admin|merchant|stores|online-stores|product-click|catalog)(?:\/|$)/.exec(path);
  if (!group || (code < 500 && code !== 429)) return;
  try {
    env?.CC_PERF?.writeDataPoint({indexes:['api-failure'],blobs:['api-failure',group[1]],
      doubles:[Math.max(0,Date.now()-started),code,0]});
  } catch { /* Observability must not affect the response. */ }
}

export function wrapSite(site, clock = Date.now) {
  const timing = optionalBudget(100);
  const clicks = optionalBudget(60);
  const clickMetrics = optionalBudget(70);
  const diagnostics = optionalBudget(10);
  // Protect revision lookups as well as the concurrency-limited catalog fills.
  // Public searches must not draw from the save or measurement budgets.
  const catalogReads = optionalBudget(96);
  let failures = 0, until = 0, muted = 0;
  // At most one signal per category and minute in this isolate. No user, IP or URL.
  const sampled = new Map();
  return {
    ...site,
    async fetch(request,env,ctx) {
      const {pathname} = new URL(request.url);
      const start = clock();
      let response;
      const click = pathname === '/api/product-click' && request.method === 'POST';
      let localLimit = false;
      try {
        const denied = guardRequest(request);
        const budget = pathname === '/api/ui-timing' ? timing : pathname === '/api/product-click' ? clicks
          : /^\/api\/catalog\/page\/?$/.test(pathname) ? catalogReads : null;
        localLimit = !denied && request.method === 'POST' && !!budget && !budget(start);
        response = denied || (localLimit
          ? new Response(null,{status:429,headers:{'Retry-After':'1'}})
          : await site.fetch(request,env,ctx));
        response = await guardResponse(request,response);
      } catch {
        response = await guardResponse(request,new Response(null,{status:503}));
      }
      // Only repeated upstream failures trigger an incident. No input values,
      // addresses, credentials, URLs or per-user state enter this signal.
      if (pathname === '/api/catalog/page' && request.method === 'POST' && response.status >= 500 && start >= muted) {
        if (start >= until) { failures = 0; until = start + 60_000; }
        if (++failures === 5) {
          muted = start + 300_000;
          try {
            env?.CC_PERF?.writeDataPoint({ indexes:['catalog'], blobs:['catalog','repeated_failures'], doubles:[0,503,0] });
          } catch { /* A measurement must not alter the response. */ }
        }
      }
      if ((response.status >= 500 || response.status === 429) && diagnostics(start)) {
        reportFailure(env,pathname,response.status,start);
      }
      if (response.status === 403 && api.test(pathname)) {
        const bucket = /^\/api\/admin(?:\/|$)/.test(pathname) ? 'admin' : 'other';
        if (!sampled.has(bucket) || start - sampled.get(bucket) >= 60_000) {
          sampled.set(bucket, start);
          try {
            env?.CC_PERF?.writeDataPoint({indexes:['api-denial'],blobs:['api-denial',bucket],doubles:[0,403,0]});
          } catch { /* An unavailable counter must never affect authorization. */ }
        }
      }
      if (click && clickMetrics(start)) {
        const code = response.status;
        const outcome = localLimit ? 'edge_limit' : code === 429 ? 'database_limit'
          : code === 204 ? 'accepted' : code >= 500 ? 'unavailable' : 'rejected';
        try {
          env?.CC_PERF?.writeDataPoint({indexes:['click'],blobs:['click',outcome],
            doubles:[Math.max(0,clock()-start),code,0]});
        } catch { /* A click must be optional. */ }
      }
      return response;
    }
  };
}
