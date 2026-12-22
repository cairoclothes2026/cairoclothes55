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
      html = html.replace(old,name === '/cc-interface-16.css' ? name+'?v=2' : name);
    }
    return html;
  });
  entries.forEach((key,i) => mods.set(key,layouts[i]));
  mods.set('silk-assets.js','export default '+JSON.stringify({...art,...assets})+';\n');
}

export function applyFilterPalette(mods, css) {
  const raw = mods.get('silk-assets.js');
  if (mods.size!==228 || !mods.has('guard.js') || !raw?.startsWith('export default ') ||
      !raw.endsWith(';\n')) throw Error('Unexpected filter bundle');
  const art = JSON.parse(raw.slice(15,-2));
  const key = '/cc-interface-16.css';
  const prior = art[key];
  if (!prior || !prior.includes('cc-filters') || prior === css ||
      prior.replace('@media (hover: none), (any-pointer: coarse) {\n    html body .cc-home .cc-mobile-search', '@media (max-width: 600px) {\n    html body .cc-home .cc-mobile-search') !== css)
    throw Error('Unexpected filter styles');
  const layouts = ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js'];
  for(const name of layouts) {
    const html = mods.get(name);
    if (html?.split(key).length!==2 || html.includes(key+'?')) throw Error('Unexpected stylesheet link');
  }
  for(const name of layouts) mods.set(name,mods.get(name).replace(key,key+'?v=2'));
  art[key]=css;
  mods.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
}
