// Preserve the production Worker, grid, upload pipeline and bindings. Apply
// only reviewed UI modules to the complete, pinned 17.5 module graph.
export function applyDirectory18(modules, update) {
  const raw = modules.get('silk-assets.js');
  if (modules.size !== 228 || !raw?.startsWith('export default ') ||
      !raw.endsWith(';\n') || !modules.has('cc-protected.js')) throw Error('Unexpected Worker');
  const art = JSON.parse(raw.slice(15, -2));
  const next = new Map(modules);
  const once = (body, prev, replacement) => {
    if (body?.split(prev).length !== 2) throw Error('Unexpected release token ' + prev);
    return body.replace(prev, () => replacement);
  };
  for (const [key, code] of Object.entries(update.ssr)) {
    if (!modules.has(key) || !/^(?:ssr\/_next\/static\/(?:AccountPortal|Discovery|StoreDirectory|StorefrontFooter|StoreOnboarding|OnlineStoresPreview)-|_next\/static\/(?:CategoryPage-|page-)|guard\.js$)/.test(key))
      throw Error('Unexpected module ' + key);
    if (code.includes('cc-mobile-notifications') || code.includes('garment-credits.txt'))
      throw Error('Retired UI ' + key);
    next.set(key, code);
  }
  if (Object.keys(update.ssr).length !== 11 || !next.get('_next/static/page-kJFlHxV7.js').includes('gridCatalog(a)'))
    throw Error('Server build incomplete');
  const manager = 'ssr/_next/static/StoreProductManager-pDK3RgTm.js';
  let original = modules.get(manager);
  for (const [from,to] of update.merchant) original = once(original,from,to);
  if (update.merchant.length !== 4 || !original.includes('cc-merchant-heading') || !original.includes('5XL+')) throw Error('Merchant update missing');
  next.set(manager, original);
  for (const key of ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js']) {
    let source = modules.get(key);
    for (const ext of ['css','mjs']) {
      const url = '/cc-interface-17.' + ext + '?v=';
      source = once(source, url+'2', url+'3');
    }
    next.set(key, source);
  }
  if (Object.keys(art).length !== 44 || Object.keys(update.assets).length !== 15 ||
      Object.keys(update.urls).length !== 12 || !update.assets['/cc-manager-18.mjs']?.includes('product-photo-worker.js'))
    throw Error('Incomplete assets');
  for (const key of ['vinext-client-assets.js', '__vite_rsc_assets_manifest.js']) {
    let manifest = next.get(key);
    for (const [from,to] of Object.entries(update.urls)) {
      if (!manifest.includes(from) || !update.assets[to.split('?')[0]]) throw Error('Missing '+from+' in '+key);
      manifest = manifest.replaceAll(from,to);
    }
    next.set(key,manifest);
  }
  next.set('silk-assets.js','export default '+JSON.stringify({...art, ...update.assets})+';\n');
  return next;
}
