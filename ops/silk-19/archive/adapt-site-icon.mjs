export function addSearchIcon(mods, png, ico) {
  const previous='/cairo-clothes-shirt.png', mark='/cairo-clothes-hanger.png';
  if(mods.size!==226||!mods.get('cc-release.js')?.includes('gridResponse(') ||
     !png.startsWith('iVBORw0KGgo')||!ico.startsWith('AAABAA'))throw Error('Unexpected source or format');
  for(const name of ['_next/static/HomePage-ziaapbkl.js','_next/static/base-metadata-6qv21GDB.js','ssr/_next/static/global-not-found-CkS4G4IM.js']){
    const source=mods.get(name);
    if(!source||source.split(previous).length!==2)throw Error('Unexpected icon entry '+name);
    mods.set(name,source.replace(previous,mark));
  }
  const raw=mods.get('silk-assets.js');
  if (!raw?.startsWith('export default {')||!raw.endsWith('};\n'))throw Error('Unexpected assets');
  const art=JSON.parse(raw.slice('export default '.length,-2));
  if(Object.keys(art).length!==10||!art['/cc-interface-12.mjs'])throw Error('Missing interface assets');
  art[mark]=png;
  art['/favicon.ico']=ico;
  mods.set('silk-assets.js','export default '+JSON.stringify(art)+';\n');
  return mods;
}
