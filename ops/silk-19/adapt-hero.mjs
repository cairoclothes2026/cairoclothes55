// Apply the reviewed WebGL scene to the v17.2 Worker. Leave unrelated modules,
// including the cached catalog and the photo delivery pipeline, intact.
export function applyHero17(modules, update) {
  const frame='/images/cc-walk-frame-17-2.webp';
  const server='ssr/_next/static/home-Dcvja-1a.js';
  const home='_next/static/HomePage-ziaapbkl.js';
  const entry='_next/static/worker-entry-_JldUzuT.js';
  const sections='/cc-sections-17.mjs', discovery='/cc-discovery-17.mjs';
  const loader='/cc-hero-17.mjs', scene='/cc-scene-17.mjs';
  const raw=modules.get('silk-assets.js');
  if (modules.size!==228 || !raw?.startsWith('export default {') || !raw.endsWith('};\n'))
    throw Error('Unexpected v17.2 bundle');
  const art=JSON.parse(raw.slice(15,-2));
  const next=new Map(modules);
  function replace(text, search, value, count=1) {
    if(text?.split(search).length!==count+1)throw Error('Unexpected reference count for '+search);
    return text.replaceAll(search,value);
  }
  function version(text,path,count=1){
    if(text.includes(path+'?'))throw Error('Already versioned '+path);
    return replace(text,path,path+'?v=2',count);
  }
  if(Object.keys(art).length!==43 || art[frame] || !art['/cc-strip-17.css']?.includes('@keyframes cc-steps {') ||
      !modules.get(entry)?.includes('/cc-strip-17.css?v=2') || !modules.get(entry)?.includes('/cc-interface-17.css?v=2'))
    throw Error('Wrong styles or release base');
  for (const [old,fresh] of [[modules.get(server),update.ssr],[art[sections],update.sections]]) {
    // Keep the other home sections and their imported symbols byte-identical.
    const pos=old.indexOf('cc-hero-media');
    const a=old.lastIndexOf('function ',pos),b=old.indexOf('function ',pos);
    if(pos<0 || a<0 || b<0 || !old.includes('cairo-shopping-family.webp') ||
       !fresh.startsWith(old.slice(0,a)) || !fresh.endsWith(old.slice(b)) ||
       !fresh.includes('data-cc-scene') || !fresh.includes(frame) || fresh.includes('cairo-shopping-family'))
      throw Error('Unexpected home section diff');
  }
  if(!update.loader.includes('./cc-scene-17.mjs?v=2') || update.loader.includes('cairo-shopping-family') ||
     !update.scene.includes('cyc(frame / 900)') || !update.frame.startsWith('UklGR') ||
     !update.release.includes(frame) || !modules.get('cc-release.js')?.includes('gridResponse('))
    throw Error('Incomplete scene');
  next.set('cc-release.js',update.release);
  next.set(server,update.ssr);
  next.set(home,version(modules.get(home),loader));
  next.set(entry,replace(modules.get(entry),'/images/cairo-shopping-family-mobile.webp,/images/cairo-shopping-family.webp,',frame+','));
  for (const [name,count] of [['vinext-client-assets.js',2],['__vite_rsc_assets_manifest.js',1]]) {
    const source=version(modules.get(name),sections,4);
    next.set(name,version(source,discovery,count));
  }
  art[discovery]=version(art[discovery],sections);
  art[sections]=update.sections;
  art[loader]=update.loader;
  art[scene]=update.scene;
  art[frame]=update.frame;
  next.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
  return next;
}
