import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const destination = new URL(request.url);
  if (destination.hostname === 'cairoclothes.com' && request.headers.get('x-forwarded-proto') === 'http') {
    destination.protocol = 'https:';
    destination.port = '';
    return NextResponse.redirect(destination, 308);
  }

  if (!/^\/en(?:\/|$)/.test(destination.pathname) || !['GET', 'HEAD'].includes(request.method)) {
    return NextResponse.next();
  }

  // The language switch and subsequent in-site links are same-origin navigations.
  // Fall back to Referer only on browsers that omit Fetch Metadata.
  const site = request.headers.get('sec-fetch-site');
  const internal = site === 'same-origin' ||
    (site === null && request.headers.get('referer')?.startsWith(destination.origin + '/'));
  const headers = { 'Cache-Control': 'private, no-store' };
  if (internal) return NextResponse.next({ headers });

  const path = destination.pathname.slice(3);
  destination.pathname = path && path !== '/' ? '/ar' + path : '/';
  return NextResponse.redirect(destination, { status: 307, headers });
}

export const config = {
  matcher: [
    { source: '/en/:path*' },
    {
      source: '/:path*',
      has: [{ type: 'header', key: 'x-forwarded-proto', value: 'http' }],
    },
  ],
};
