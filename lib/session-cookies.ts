// The browser SDK refreshes the shared session itself. Only the separate reset
// marker is HttpOnly. Keep the server and browser cookie attributes consistent.
export function sessionCookieOptions() {
  const secure = typeof window === 'undefined'
    ? process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https://') || process.env.NODE_ENV === 'production'
    : window.location.protocol === 'https:';
  return { path: '/', sameSite: 'lax', secure } as const;
}
