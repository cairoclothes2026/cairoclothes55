// Incremental rollout from 2d8324b4-6f96-49c7-9387-abc393b096cf. Do not migrate a changed bundle.
export function applyMotion(mods, assets) {
  const expected = ["/cc-header-15.css","/cc-interface-15.css","/cc-interface-15.mjs","/cc-nav-15.mjs","/cc-hero-15.mjs","/cc-scene-15.mjs","/cc-family-15.webp","/cc-street-15.webp"];
  const raw = mods.get('silk-assets.js');
  if (mods.size !== 228 || !mods.has('cc-protected.js') || !mods.has('guard.js') ||
      !raw?.startsWith('export default ') || !raw.endsWith(';\n')) throw Error('Unexpected bundle');
  const art = JSON.parse(raw.slice('export default '.length, -2));
  if (Object.keys(art).length !== 16 || !art['/cc-silk-19a-still.svg'] ||
      Object.keys(assets).length !== expected.length ||
      expected.some(k => Object.hasOwn(art,k) || typeof assets[k] !== 'string' || !assets[k].length))
    throw Error('Asset mismatch');
  const update = (name, changes) => {
    let source = mods.get(name);
    for (const [from,to] of changes) {
      if (source?.split(from).length !== 2) throw Error('Unexpected entry: '+name+' '+from);
      source = source.replace(from,to);
    }
    mods.set(name,source);
  };
  for (const name of ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js']) {
    update(name, [
      ['/cc-silk-19a.css?v=4','/cc-header-15.css'],
      ['/cc-interface-13.css','/cc-interface-15.css'],
      ['/cc-interface-13.mjs','/cc-interface-15.mjs']
    ]);
  }
  update('_next/static/HomePage-ziaapbkl.js',[['/cc-walk-1.mjs?v=7','/cc-hero-15.mjs']]);
  mods.set('silk-assets.js','export default '+JSON.stringify({...art,...assets})+';\n');
}
