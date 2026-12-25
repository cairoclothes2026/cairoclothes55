// Apply only the reviewed Discovery SSR/client pair and strip styles to v17.3.
// Input comes from prepare-browse.mjs after a clean Vinext build.
export function applyStrip17(modules, update) {
  const server='ssr/_next/static/Discovery-fgruqcHk.js';
  const client='/cc-discovery-17.mjs', css='/cc-strip-17.css';
  const raw=modules.get('silk-assets.js');
  if(modules.size!==228 || !raw?.startsWith('export default {') || !raw.endsWith('};\n'))
    throw Error('Unexpected v17.3 bundle');
  const art=JSON.parse(raw.slice(15,-2));
  const next=new Map(modules);
  function replace(text,a,b,n=1) {
    if(text?.split(a).length!==n+1)throw Error('Unexpected occurrences of '+a);
    return text.replaceAll(a,b);
  }
  if(Object.keys(art).length!==44 || !art[css]?.includes('.cc-strip-row') ||
     !update.assets[css]?.includes('cc-home-first-screen > .cc-strip') || update.assets[css].includes('cc-strip-row'))
    throw Error('Unexpected strip styles');
  // Compare the full build against the precise change in JSX, rejecting any unrelated edits.
  function verify(old, fresh, runtime, component) {
    const jsx='(0,'+runtime+'.jsx)', strip=jsx+'('+component+',{locale:e})';
    let expected=replace(old,','+strip+']}),'+jsx+'(`section`,{className:`cc-mobile-categories`',
      ','+jsx+'(`section`,{className:`cc-mobile-categories`');
    const form=',D&&(0,'+runtime+'.jsxs)(`form`,{className:`cc-mobile-search`';
    expected=replace(expected,form,','+strip+']})'+form);
    expected=replace(expected,'(0,'+runtime+'.jsxs)(`ul`,{className:`cc-grid`,children:[',
      jsx+'(`ul`,{className:`cc-grid`,children:');
    expected=replace(expected,','+jsx+'(`li`,{role:`presentation`,className:`cc-strip-row`,children:'+strip+'})]','');
    expected=replace(expected,',!Y.length&&'+jsx+'(`div`,{className:`cc-strip-row`,children:'+strip+'})','');
    if(expected!==fresh || fresh.includes('cc-strip-row'))throw Error('Unexpected Discovery changes');
    return fresh;
  }
  next.set(server,verify(modules.get(server),update.ssr[server],'N','u'));
  const sections='/cc-sections-17.mjs';
  art[client]=verify(art[client],replace(update.assets[client],sections,sections+'?v=2'),'M','m');
  art[css]=update.assets[css];
  next.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
  for(const [id,path,n] of [
    ['__vite_rsc_assets_manifest.js',client,1],['vinext-client-assets.js',client,2],
    ['_next/static/worker-entry-_JldUzuT.js',css,1],['_next/static/layout-CP-Swm2_.js',css,1]
  ]) next.set(id,replace(modules.get(id),path+'?v=2',path+'?v=3',n));
  return next;
}
