import type { NextConfig } from 'next';

const securityHeaders = [
  // Stops other sites from framing the admin, dashboard and account pages.
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy-Report-Only', value: "script-src 'self'" },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The site asks for the visitor's location itself; nothing else needs these.
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
];

const accountRoutes = [
  'account', 'admin', 'auth', 'favorites', 'forgot-password', 'join-store',
  'login', 'register', 'reset-password', 'store-dashboard', 'subscriptions', 'unsubscribe',
];

const nextConfig: NextConfig = {
  experimental: { globalNotFound: true },
  reactStrictMode: true,
  poweredByHeader: false,
  // Vinext 1.4.8 leaves streamed canonical and hreflang tags in the body after
  // hydration. This option replaces its list, so keep the defaults plus Googlebot.
  htmlLimitedBots: /(?:^|[^\w-])[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Googlebot/i,
  redirects: () => [
    { source: '/ar', destination: '/', permanent: true },
    ...['cairo-shopping-hero.webp','cairo-shopping-hero-framed.webp','cairo-shopping-hero.png'].map(file => ({
      source: '/images/' + file, destination: '/images/cc-walk-frame-17-3.webp', permanent: false,
    })),
  ],
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
    ...accountRoutes.map(route => ({
      source: `/:locale/${route}/:path*`,
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    })),
  ],
  images: {
    deviceSizes: [360, 640, 828, 1080, 1280, 1920],
    maximumRedirects: 0,
    dangerouslyAllowLocalIP: false,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
