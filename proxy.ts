import { NextResponse, type NextRequest } from 'next/server';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

// Browser API writes use JSON, except for the merchant's product image upload.
// Check these before parsing the body. Handlers still enforce user and store access.
function apiResponse(request: NextRequest, destination: URL) {
  const { method, headers } = request;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    if (headers.get('origin') !== destination.origin || headers.get('sec-fetch-site') === 'cross-site') {
      return NextResponse.json({ error: 'invalid_origin' }, { status: 403, headers: privateHeaders });
    }
    const type = headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    const imageUpload = type === 'multipart/form-data' &&
      /^\/api\/merchant\/products\/?$/.test(destination.pathname) &&
      (method === 'POST' || method === 'PATCH');
    if (type !== 'application/json' && !imageUpload) {
      return NextResponse.json({ error: 'unsupported_media_type' }, { status: 415, headers: privateHeaders });
    }
  }
  return NextResponse.next({ headers: privateHeaders });
}

export function proxy(request: NextRequest) {
  const destination = new URL(request.url);
  if (destination.hostname === 'cairoclothes.com' && request.headers.get('x-forwarded-proto') === 'http') {
    destination.protocol = 'https:';
    destination.port = '';
    return NextResponse.redirect(destination, { status: 308, headers: privateHeaders });
  }

  if (destination.pathname.startsWith('/api/')) return apiResponse(request, destination);
  if (destination.pathname.startsWith('/auth/')) {
    // OAuth redirects can receive a code and set session cookies.
    return NextResponse.next({ headers: { ...privateHeaders, 'Referrer-Policy': 'no-referrer' } });
  }

  if (!/^\/en(?:\/|$)/.test(destination.pathname) || !['GET', 'HEAD'].includes(request.method)) {
    return NextResponse.next();
  }

  // The language switch and subsequent in-site links are same-origin navigations.
  // Fall back to Referer only on browsers that omit Fetch Metadata.
  const site = request.headers.get('sec-fetch-site');
  const internal = site === 'same-origin' ||
    (site === null && request.headers.get('referer')?.startsWith(destination.origin + '/'));
  if (internal) return NextResponse.next({ headers: privateHeaders });

  const path = destination.pathname.slice(3);
  destination.pathname = path && path !== '/' ? '/ar' + path : '/';
  return NextResponse.redirect(destination, { status: 307, headers: privateHeaders });
}

export const config = {
  matcher: [
    { source: '/api/:path*' },
    { source: '/auth/:path*' },
    { source: '/en/:path*' },
    {
      source: '/:path*',
      has: [{ type: 'header', key: 'x-forwarded-proto', value: 'http' }],
    },
  ],
};
