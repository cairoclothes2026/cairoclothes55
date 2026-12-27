import { publicReader } from './catalog-client';
import { mapCoordinates } from './map-location';
import { DEMO_STORE_IDS } from './demo-filter';

type Point = { latitude: number; longitude: number };
type Bounds = { area_id: string; south: number; north: number; west: number; east: number; needs_link: boolean };

// Conservative spherical envelope. Preserve adjacent districts and areas with
// legacy links. Neither visitor coordinates nor the bounding box enter the RPC.
export function nearbyAreas(bounds: Bounds[], point: Point, km: number) {
  const angle = km / 6371;
  const dy = angle * 180 / Math.PI;
  const dx = Math.abs(point.latitude) + dy >= 90 ? 180 :
    Math.asin(Math.min(1, Math.sin(angle) / Math.cos(point.latitude * Math.PI / 180))) * 180 / Math.PI;
  return bounds.filter(b => b.needs_link ||
    (b.south != null && b.north >= point.latitude - dy && b.south <= point.latitude + dy &&
      [-360, 0, 360].some(delta => b.east >= point.longitude + delta - dx && b.west <= point.longitude + delta + dx)))
    .map(b => b.area_id);
}

// Exact device coordinates never leave the browser. Only a deliberate nearby
// search loads the public pin index, with no addresses, photos or shop details.
export async function publicPins(signal: AbortSignal, point: Point, km: number) {
  const db = publicReader();
  const pins: { id: string; areaId: string; latitude: number; longitude: number }[] = [];
  const bounds = await db.rpc('cc_pin_bounds').abortSignal(signal);
  signal.throwIfAborted();
  if (bounds.error || !Array.isArray(bounds.data)) throw new Error('location_unavailable');
  const areas = nearbyAreas(bounds.data, point, km);
  for (let i = 0; i < areas.length; i += 32) {
    const subset = areas.slice(i, i + 32);
    let last = '';
    let remaining = Infinity;
    for (;;) {
      const request = db.from('stores').select('id,area_id,latitude,longitude,location_url', { count: last ? undefined : 'exact' }).in('area_id', subset)
        .eq('status','active').order('id').limit(500);
      if (last) request.gt('id', last);
      const { data, error, count } = await request.abortSignal(signal);
      signal.throwIfAborted();
      if (error || !data) throw new Error('location_unavailable');
      for (const row of data) {
        if (DEMO_STORE_IDS.has(row.id)) continue;
        const position = Number.isFinite(row.latitude) && Number.isFinite(row.longitude)
          ? { latitude: Number(row.latitude), longitude: Number(row.longitude) }
          : row.location_url && mapCoordinates(row.location_url);
        if (position) pins.push({ id: row.id, areaId: row.area_id, ...position });
      }
      if (count != null) remaining = count;
      remaining -= data.length;
      if (data.length < 500 || remaining <= 0) break;
      last = data[data.length - 1].id;
    }
  }
  return pins;
}
