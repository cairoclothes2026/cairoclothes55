// Guarded upgrade of the v13 production worker. The normal Next build consumes
// the TypeScript modules directly. Strip only types for the existing edge build.
export function applyOutbound(mods, imagePolicy, mapPolicy) {
  const root = '_next/static/';
  const paths = root + 'product-image-path-D0_HyQmj.js';
  const uploads = root + 'product-image-mfaSb_Gf.js';
  const media = root + 'route-DdqK9U61.js';
  const products = root + 'route-Bb8oX71d.js';
  const location = root + 'route-Cy6d_2rm.js';
  const origin = 'https://njngevsrmxecrpwfhzdx.supabase.co';
  function replace(value, before, after) {
    if (value.split(before).length !== 2) throw Error('Unexpected v13 module contents');
    return value.replace(before, () => after);
  }
  const old = mods.get(paths);
  if (!old?.includes('export{n,t};') || !old.includes(origin)
    || !mods.get(media)?.includes('stores!inner(status)') || !mods.get(media).includes('cc-published-photos-v1')
    || !mods.get(products)?.includes('isRoundedSale(') || !mods.get(location)?.includes('store_access_denied')
    || !imagePolicy.includes('function storageImageUrl(') || !mapPolicy.includes('function resolvePin(')) {
    throw Error('Unexpected outbound policy baseline');
  }

  const policy = replace(imagePolicy, 'process.env.NEXT_PUBLIC_SUPABASE_URL', JSON.stringify(origin));
  const policyModule = './product-image-path-D0_HyQmj.js';
  const fromStorage = 'import{storageImageUrl}from"' + policyModule + '";';
  const change = new Map();
  change.set(paths, policy + '\nexport {isProductImageId as t, productImagePath as n};\n');
  const uploadSource = mods.get(uploads);
  const checker = uploadSource.match(/function s\(e,t\)\{try\{let n=new URL\(e\);[^\n]+?(?=function c\(e\))/)?.[0];
  if (!checker?.includes('/product-images/')) throw Error('Unexpected merchant validator');
  change.set(uploads, fromStorage + replace(uploadSource, checker,
    'function s(e,t){return typeof t==="string"&&storageImageUrl(e,t)!==undefined}'));
  change.set(products, replace(mods.get(products),
    'e.username||e.password)return null;l=e.toString()', 'e.username||e.password||e.href!==o)return null;l=e.toString()'));

  let serve = replace(mods.get(media), 'import{n as a,t as o}from"' + policyModule + '";',
    'import{storageImageUrl,t as o}from"' + policyModule + '";');
  serve = replace(serve,
    'let o=r?.images?.[0];return!r||r.id!==n||!r.store_id||!t([r]).length||!o||!a(n,o,r.store_id)?p(404):',
    'if(!r||r.id!==n||!r.store_id||!t([r]).length)return p(404);let o=storageImageUrl(r.images?.[0],r.store_id);return !o?p(404):');
  change.set(media, replace(serve, 'fetch(e.image,{method:t,redirect:`manual`',
    'fetch(e.image,{method:t,credentials:"omit",redirect:`manual`'));

  let route = mods.get(location);
  const pin = route.match(/async function a\(e\)\{if\(!e\)return null;[^\n]+?(?=async function o\(n\))/)?.[0];
  if (!pin?.includes('maps.app.goo.gl')) throw Error('Unexpected map resolver');
  const resolver = replace(mapPolicy, "import { mapCoordinates, parseMapLocation } from '@/lib/map-location';",
    'const mapCoordinates=n,parseMapLocation=t;').replace('export async function resolvePin(', 'async function resolvePin(');
  route = replace(route, pin, '\n' + resolver + '\n');
  change.set(location, replace(route, 'await a(l)', 'await resolvePin(l)'));
  for (const [path, body] of change) mods.set(path, body);
}
