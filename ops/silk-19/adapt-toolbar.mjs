// Incremental adapter for the published motion release 03d3d008-9c88-4e10-b22c-45a91455a204.
export function applyToolbar(mods, assets) {
  const names = ["/cc-header-16.css","/cc-interface-16.css","/cc-interface-16.mjs","/cc-nav-16.mjs"];
  const raw = mods.get('silk-assets.js');
  if (mods.size !== 228 || !mods.has('cc-protected.js') || !mods.has('guard.js') ||
      !raw?.startsWith('export default ') || !raw.endsWith(';\n')) throw Error('Unexpected bundle');
  const art = JSON.parse(raw.slice('export default '.length,-2));
  if (Object.keys(art).length !== 24 || !art['/cc-hero-15.mjs'] ||
      Object.keys(assets).length !== names.length ||
      names.some(k => Object.hasOwn(art,k) || typeof assets[k] !== 'string' || !assets[k].length))
    throw Error('Unexpected assets');
  const entries = ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js'];
  const layouts = entries.map(key => {
    let html = mods.get(key);
    for (const name of names.slice(0,3)) {
      const old = name.replace('-16.','-15.');
      if (html?.split(old).length !== 2) throw Error('Unexpected layout: '+key);
      html = html.replace(old,name);
    }
    return html;
  });
  entries.forEach((key,i) => mods.set(key,layouts[i]));
  mods.set('silk-assets.js','export default '+JSON.stringify({...art,...assets})+';\n');
}
