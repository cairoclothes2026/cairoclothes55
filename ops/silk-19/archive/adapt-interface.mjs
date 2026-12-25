// The live deployment retains its revision-protected catalog, RSC build,
// static bindings and admin/pricing backend. Only the two layouts gain new links.
export function addInterface(mods, assets) {
  if (mods.size!==226 || !mods.has('cc-release.js') || !mods.has('metrics.js') ||
      !mods.get('_next/static/HomePage-ziaapbkl.js')?.includes('/cc-walk-1.mjs?v=7')) throw Error('Wrong release');
  for (const [file,runtime] of [['_next/static/layout-CP-Swm2_.js','p'],['_next/static/worker-entry-_JldUzuT.js','Z']]) {
    const source=mods.get(file);
    const tag='(0,'+runtime+'.jsx)(`link`,{rel:`stylesheet`,href:`/cc-silk-19a.css?v=4`})';
    if (!source || source.split(tag).length!==2 || source.includes('/cc-interface-12.')) throw Error('Unexpected layout '+file);
    const style='(0,'+runtime+'.jsx)(`link`,{rel:`stylesheet`,href:`/cc-interface-12.css`})';
    const script='(0,'+runtime+'.jsx)(`script`,{type:`module`,async:!0,src:`/cc-interface-12.mjs`})';
    mods.set(file,source.replace(tag,()=>[tag,style,script].join(',')));
  }
  const raw=mods.get('silk-assets.js');
  if (!raw?.startsWith('export default {') || !raw.endsWith('};\n')) throw Error('Unexpected artwork module');
  const original=JSON.parse(raw.slice('export default '.length,-2));
  if (Object.keys(original).length!==5 || !original['/cc-walk-1.mjs']?.includes('streetCamera(phase)')) throw Error('Unexpected hero');
  const expected=['/cc-interface-12.css','/cc-interface-12.mjs','/cc-nav-12.mjs','/cc-price-12.mjs','/cc-auth-12.mjs'];
  if (Object.keys(assets).length!==expected.length || expected.some(key=>typeof assets[key]!=='string'||assets[key].length<500)) throw Error('Missing UI resources');
  mods.set('silk-assets.js','export default '+JSON.stringify({...original,...assets})+';\n');
  return mods;
}
