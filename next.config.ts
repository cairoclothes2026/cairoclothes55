import type { NextConfig } from 'next';

const securityHeaders = [
  // Stops other sites from framing the admin, dashboard and account pages.
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: 'Content-Security-Policy-Report-Only', value: "script-src 'self'" },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The site asks for the visitor's location itself; nothing else needs these.
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  redirects: () => [
    { source: '/ar', destination: '/', permanent: true },
  ],
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
  ],
  images: {
    deviceSizes: [360, 640, 828, 1080, 1280, 1920],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
