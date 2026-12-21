import { mapCoordinates, parseMapLocation } from '@/lib/map-location';

// Extract coordinates locally whenever possible. Only the opaque share code
// may leave the site, never a merchant's query string, cookies or headers.
function shortMapTarget(url: URL) {
  const code = url.origin === 'https://maps.app.goo.gl'
    ? /^\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)?.[1] : undefined;
  if (code) return 'https://maps.app.goo.gl/' + code;
  const legacy = url.origin === 'https://goo.gl'
    ? /^\/maps\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)?.[1] : undefined;
  if (legacy) return 'https://goo.gl/maps/' + legacy;
}

export async function resolvePin(location: string | null) {
  let current = parseMapLocation(location);
  const seen = new Set<string>();
  const signal = AbortSignal.timeout(3000);
  while (current) {
    const coords = mapCoordinates(current);
    if (coords) return coords;
    const target = shortMapTarget(new URL(current));
    if (!target || seen.has(target) || seen.size >= 4 || signal.aborted) break;
    seen.add(target);
    try {
      const response = await fetch(target, {
        method: 'HEAD', redirect: 'manual', credentials: 'omit', cache: 'no-store', signal,
      });
      const next = response.headers.get('location');
      await response.body?.cancel();
      if (!next || next.length > 2000 || ![301, 302, 303, 307, 308].includes(response.status)) break;
      current = parseMapLocation(new URL(next, target).href);
    } catch { break; }
  }
  return null;
}
