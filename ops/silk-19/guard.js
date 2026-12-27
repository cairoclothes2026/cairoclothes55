// Mirror proxy.ts at the edge so responses returned before the app still follow
// the same policy. Authentication and membership checks remain in the handlers.
const api = /^\/(?:ar\/|en\/)?api(?:\/|$)/i;
const privatePage = /^\/(?:ar\/|en\/)?(?:account|admin|auth|favorites|forgot-password|join-store|login|register|reset-password|store-dashboard|merchant|subscriptions|unsubscribe)(?:\/|$)/i;
const authPage = /^\/(?:ar\/|en\/)?(?:auth|forgot-password|reset-password)(?:\/|$)/i;
// These site integrations are not live. Do not enable callbacks until the
// selected provider's signature, event id and account checks are implemented.
const reserved = /^\/(?:ar\/|en\/)?api\/(?:payments?|checkout|webhooks?(?:\/payments?)?|billing|ai|agents?)(?:\/|$)/i;
const safe = new Set(['GET', 'HEAD', 'OPTIONS']);
const publicErrors = new Set([
  'applications_unavailable', 'review_failed', 'membership_unavailable',
  'store_unavailable', 'stores_unavailable', 'products_unavailable',
  'image_upload_failed', 'location_not_saved',
  'account_type_unavailable', 'area_unavailable', 'address_not_saved', 'service_unavailable'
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
  if (/^\/(?:sage-tee|taupe-shorts|ivory-sweatshirt)-3d\.webp$/i.test(assetPath) ||
      /^\/garment-credits\.txt\/?$/i.test(assetPath) ||
      /^\/(?:backups?|db-backups?)(?:\/|$)/i.test(assetPath) ||
      /\.(?:sql|bak|dump|sqlite3?)(?:\.(?:gz|zip|bz2|xz))?\/?$/i.test(assetPath)) {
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
  if (authPage.test(pathname)) headers.set('Referrer-Policy', 'no-referrer');
  if (response.status>=500 || isAPI || privatePage.test(pathname) || headers.has('Set-Cookie') || request.headers.has('Authorization')) {
    headers.set('Cache-Control', privateCache);
    for (const key of ['CDN-Cache-Control','Cloudflare-CDN-Cache-Control','Surrogate-Control']) headers.delete(key);
  }
  headers.delete('X-Powered-By');
  return new Response(body, { status:response.status, statusText:redact ? '' : response.statusText, headers });
}

// A small per-isolate burst guard supplements (never replaces) database quotas.
// No raw addresses, account IDs or request bodies survive a request. Rotate
// the randomly salted counters each minute and bound memory on busy edges.
const burstLimits = new Map([
  ['catalog/page', 180], ['merchant/products', 90], ['stores', 30], ['merchant/store-address', 60], ['merchant/store-location', 60],
  ['account/delete', 15], ['admin/photo-alerts', 12], ['ui-timing', 240],
  ['product-click', 240]
]);
function burstGuard() {
  const counts = new Map();
  let windowEnd = 0, salt;
  return async request => {
    if (safe.has(request.method)) return;
    const path = new URL(request.url).pathname.replace(/^\/(?:ar\/|en\/)?api\//i,'').replace(/\/$/,'');
    const limit = burstLimits.get(path);
    const address = request.headers.get('cf-connecting-ip');
    if (!limit || !address || address.length > 64) return;
    const now = Date.now();
    if (now >= windowEnd) {
      windowEnd = now + 60000;
      salt = crypto.randomUUID();
      counts.clear();
    }
    const epoch = windowEnd;
    const bytes = new TextEncoder().encode(salt + '/' + path + '/' + address);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    if (epoch !== windowEnd) return;
    const key = new DataView(digest).getBigUint64(0);
    const n = counts.get(key) || 0;
    if (n >= limit) {
      const seconds = Math.max(1, Math.ceil((windowEnd - now) / 1000));
      return Response.json({ error:'rate_limited', retry_after:seconds }, {
        status:429, headers:{'Retry-After':String(seconds),'Cache-Control':privateCache}
      });
    }
    if (n || counts.size < 8192) counts.set(key, n+1);
  };
}

export function wrapSite(site) {
  const checkBurst = burstGuard();
  return {
    ...site,
    async fetch(request,env,ctx) {
      try {
        const response = guardRequest(request) ?? await checkBurst(request) ?? await site.fetch(request,env,ctx);
        return await guardResponse(request,response);
      } catch {
        const generic = new Response(null,{status:503});
        return guardResponse(request,generic);
      }
    }
  };
}
