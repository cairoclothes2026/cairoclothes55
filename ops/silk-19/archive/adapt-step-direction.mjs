// Incremental v17.4 -> v17.5 update. Roll back to 4c4106c4-51e3-4e2f-8347-a45500faa114.
export function applyStepDirection(mods, css) {
  const server='ssr/_next/static/home-Dcvja-1a.js';
  const client='/cc-sections-17.mjs', discovery='/cc-discovery-17.mjs', style='/cc-strip-17.css';
  const raw=mods.get('silk-assets.js');
  if(mods.size!==228 || !mods.has('guard.js') || !raw?.startsWith('export default {') || !raw.endsWith('};\n'))
    throw Error('Unexpected v17.4 bundle');
  const art=JSON.parse(raw.slice(15,-2));
  if(Object.keys(art).length!==44 || !art[style]?.includes('--steps-start') ||
     !css.includes('translateX(var(--steps-end))') || css.includes('cc-strip-toggle'))
    throw Error('Unexpected strip stylesheet');
  function replace(text,from,to,count=1) {
    if(text?.split(from).length!==count+1) throw Error('Unexpected occurrences of '+from);
    return text.replaceAll(from,to);
  }
  // Keep the existing window (and both lists) unchanged in both renderers.
  function removeToggle(code,runtime,translate,pause,play) {
    const jsx='(0,'+runtime+'.jsx)', jsxs='(0,'+runtime+'.jsxs)';
    const opening='(`section`,{className:`cc-journey cc-strip`,"aria-label":'+translate+'(e,`كيف يعمل الدليل`,`How the guide works`),children:';
    const toggle=','+jsxs+'(`label`,{className:`cc-strip-toggle`,children:['+
      jsx+'(`input`,{type:`checkbox`,className:`cc-sr`,"aria-label":'+translate+'(e,`إيقاف حركة الخطوات مؤقتًا`,`Pause steps animation`)}),'+
      jsx+'('+pause+',{size:16,"aria-hidden":`true`}),'+jsx+'('+play+',{size:16,"aria-hidden":`true`})]})]';
    return replace(replace(code,jsxs+opening+'[',jsx+opening),toggle,'');
  }
  const next=new Map(mods);
  next.set(server,removeToggle(mods.get(server),'c','o','b','x'));
  art[client]=removeToggle(art[client],'_','a','h','g');
  art[discovery]=replace(art[discovery],client+'?v=2',client+'?v=3');
  art[style]=css;
  next.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
  for(const [key,count] of [['__vite_rsc_assets_manifest.js',1],['vinext-client-assets.js',2]]) {
    const refs=replace(mods.get(key),client+'?v=2',client+'?v=3',4);
    next.set(key,replace(refs,discovery+'?v=3',discovery+'?v=4',count));
  }
  for(const key of ['_next/static/worker-entry-_JldUzuT.js','_next/static/layout-CP-Swm2_.js'])
    next.set(key,replace(mods.get(key),style+'?v=3',style+'?v=4'));
  return next;
}
