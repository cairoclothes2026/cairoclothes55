// Apply the v17 UI build to the v16.1 release without replacing the deployed
// catalog, image queue, authorization, or framework runtime. New URLs keep
// old browser tabs and their original module graph intact.
export const priorBrowseVersion = '032391d2-2566-40d9-85ff-646e823bc7f9';
export const components17 = [
  ['Discovery','Discovery-fgruqcHk.js','DFwjvyFI.js','cc-mobile-categories'],
  ['home','home-Dcvja-1a.js','DHdL7cBl.js','cc-strip-window'],
  ['PageNavigation','PageNavigation-McoUoCGB.js','BiJNbcgn.js','cc-site-tools'],
];
export const chunkPrefix = '/_next/static/chunks/';
export const client17 = {
  'DFwjvyFI.js':'/cc-discovery-17.mjs',
  'DHdL7cBl.js':'/cc-sections-17.mjs',
  'BiJNbcgn.js':'/cc-pagenav-17.mjs',
  'DIsdgCII.js':'/cc-pagelinks-17.mjs'
};

// The local Vinext build uses its own hashes for shared dependencies. Match
// the complete import contract and reuse the original dependency graph.
function contracts(code) {
  const entries=[...code.matchAll(/import(\{[^{};]+\})from"([^"]+)";/g)].map(m=>[m[1],m[2]]);
  const map=new Map(entries);
  if (!entries.length || map.size!==entries.length) throw Error('Unexpected imports');
  return map;
}
export function rebase17(fresh, original, browser) {
  const deps=contracts(original), local=contracts(fresh);
  if (deps.size!==local.size) throw Error('Import count changed');
  const dynamic=s=>[...s.matchAll(/import\(`([^\x60]+)\x60\)/g)].map(m=>m[1]).join();
  if(dynamic(fresh)!==dynamic(original))throw Error('Unexpected lazy dependency');
  let code=fresh.replace(/import(\{[^{};]+\})from"([^"]+)";/g,(_,signature,file)=>{
    const prior=deps.get(signature);
    if(!prior)throw Error('Missing deployed dependency for '+signature);
    if(!browser&&file.replace(/-.{8}\.js$/,'.js')!==prior.replace(/-.{8}\.js$/,'.js')) throw Error('Wrong dependency '+file);
    return 'import'+signature+'from"'+prior+'";';
  });
  if(browser)code=resolveClient17(code);
  if(code.includes('cc-mobile-notifications')) throw Error('Old bell in UI build');
  return code.replace(/\n\/\/# sourceMappingURL=.*$/m,'').trimEnd()+'\n';
}
export function resolveClient17(code) {
  return code.replace(/(from"|import"|import\(\x60)\.\/([\w-]+\.js)/g,
    (_,p,n)=>p+(client17[n]||chunkPrefix+n));
}
export function applyBrowse17(mods, update) {
  const raw=mods.get('silk-assets.js');
  if (mods.size!==228 || !mods.has('cc-protected.js') || !mods.has('guard.js') ||
      !raw?.startsWith('export default ') || !raw.endsWith(';\n')) throw Error('Unexpected v16 worker');
  const old=JSON.parse(raw.slice(15,-2));
  const next=new Map(mods);
  if (Object.keys(old).length!==28 || !old['/cc-header-16.css'] || !old['/cc-hero-15.mjs'])
    throw Error('Unexpected original assets');
  const assets=update.assets;
  const expected=['header-17.css','interface-17.css','strip-17.css','interface-17.mjs','nav-17.mjs','hero-17.mjs',
    'scene-17.mjs','shopA-17.webp','shopB-17.webp','family-17.webp','floor-17.webp'];
  if(Object.keys(assets).length!==expected.length+4 || [...expected.map(n=>'/cc-'+n),...Object.values(update.client)].some(n=>!assets[n]||old[n]))throw Error('Missing UI asset');
  for (const [key,code] of Object.entries(update.ssr)) {
    if(!/^ssr\/_next\/static\/(Discovery-fgruqcHk|home-Dcvja-1a|PageNavigation-McoUoCGB)\.js$/.test(key)||
       !mods.has(key)||code.includes('cc-mobile-notifications')||!code.includes('cc-strip')&&!code.includes('ccu-trigger'))
      throw Error('Unexpected SSR module '+key);
    next.set(key,code);
  }
  if(Object.keys(update.ssr).length!==3)throw Error('Missing SSR modules');
  const replaceOnce=(name,from,to)=>{
    const text=next.get(name);
    if(text?.split(from).length!==2)throw Error('Unexpected '+name+': '+from);
    next.set(name,text.replace(from,to));
  };
  for(const [name,h] of [['_next/static/worker-entry-_JldUzuT.js','Z'],['_next/static/layout-CP-Swm2_.js','p']]){
    replaceOnce(name,'/cc-header-16.css','/cc-header-17.css');
    replaceOnce(name,'/cc-interface-16.css?v=2','/cc-interface-17.css');
    const js='(0,'+h+'.jsx)(`script`,{type:`module`,async:!0,src:`/cc-interface-16.mjs`})';
    replaceOnce(name,js,'(0,'+h+'.jsx)(`link`,{rel:`stylesheet`,href:`/cc-strip-17.css`}),'+js.replace('-16.','-17.'));
  }
  replaceOnce('_next/static/HomePage-ziaapbkl.js','/cc-hero-15.mjs','/cc-hero-17.mjs');
  for(const name of ['vinext-client-assets.js','__vite_rsc_assets_manifest.js']){
    let manifest=next.get(name);
    for(const [prev,versioned] of Object.entries(update.client)){
      const url='/_next/static/chunks/'+prev;
      if(!manifest.includes(url))throw Error('Missing '+url);
      manifest=manifest.replaceAll(url,versioned);
    }
    next.set(name,manifest);
  }
  next.set('silk-assets.js','export default '+JSON.stringify({...old,...assets})+';\n');
  return applyDock17(next,update);
}

// The narrow 17.0 -> 17.1 rollout keeps the published catalog and all shared
// bundles. Path keys are query-free in the worker's static asset dictionary.
export function applyDock17(mods,update) {
  const key='ssr/_next/static/PageNavigation-McoUoCGB.js';
  if(mods.size!==228||!mods.get(key)?.includes('ccu-trigger')||!update.ssr[key]?.includes('data-cc-dock-ready'))throw Error('Unexpected navigation build');
  const old=JSON.parse(mods.get('silk-assets.js').slice(15,-2));
  if(Object.keys(old).length!==43)throw Error('Unexpected v17 assets');
  const next=new Map(mods);
  next.set(key,update.ssr[key]);
  const once=(text,from)=>{
    if(text.includes(from+'?')||text.split(from).length!==2)throw Error('Unexpected reference '+from);
    return text.replace(from,from+'?v=2');
  };
  for(const layout of ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js'])
    next.set(layout,once(next.get(layout),'/cc-interface-17.mjs'));
  for(const file of ['interface','nav','pagenav','pagelinks']){
    const path='/cc-'+file+'-17.mjs';
    if(!old[path]||!update.assets[path])throw Error('Missing '+path);
    old[path]=update.assets[path];
  }
  if(!old['/cc-pagenav-17.mjs'].includes('data-cc-dock-ready')||
     !old['/cc-nav-17.mjs'].includes('data-cc-dock-ready')||
     !old['/cc-interface-17.mjs'].includes('/cc-nav-17.mjs?v=2'))throw Error('Incomplete v17.1 assets');
  old['/cc-pagelinks-17.mjs']=once(old['/cc-pagelinks-17.mjs'],'/cc-pagenav-17.mjs');
  for(const key of ['vinext-client-assets.js','__vite_rsc_assets_manifest.js']){
    let src=next.get(key);
    for(const url of ['/cc-pagelinks-17.mjs','/cc-pagenav-17.mjs']){
      if(!src.includes(url)||src.includes(url+'?'))throw Error('Unexpected manifest');
      src=src.replaceAll(url,url+'?v=2');
    }
    next.set(key,src);
  }
  next.set('silk-assets.js','export default '+JSON.stringify(old)+';\n');
  return next;
}
