// Applies only to the pinned production build 9eafa381. Fails closed on another build.
export function parse(t){
 if(typeof t!=="string"||!t.startsWith("--"))throw Error("Expected a modules worker");
 const sep=t.split("\r\n")[0],items=t.split(sep).slice(1,-1),mods=new Map();
 for(const item of items){
   const ix=item.indexOf("\r\n\r\n"),name=item.slice(0,ix).match(/name="([^"]+)"/)?.[1];
   if(!name||!name.endsWith(".js")||mods.has(name)||!item.endsWith("\r\n"))throw Error("Unidentified part");
   mods.set(name,item.slice(ix+4,-2));
 }
 return mods
}

export function adaptHalfSpeed(mods){
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='src:`/cc-walk-1.mjs?v=5`';
 if(mods.size!==226||!mods.has('grid-catalog.js')||!file||file.split(needle).length!==2)throw Error('Unexpected release');
 mods.set(key,file.replace(needle,'src:`/cc-walk-1.mjs?v=6`'));
 return mods
}
export function adapt(mods) {
 if(mods.size!==222||!mods.has("index.js"))throw Error("Unexpected release modules");
 function change(file,needle,repl){
  let src=mods.get(file);
  if(!src||src.split(needle).length!==2)throw Error("Unexpected module: "+file);
  mods.set(file,src.replace(needle,()=>repl));
 }
 const head='(0,p.jsxs)(`head`,{children:[';
 change('_next/static/layout-CP-Swm2_.js',head,head+'(0,p.jsx)(`link`,{rel:`stylesheet`,href:`/cc-silk-19a.css`}),');
 let needle='function t(e,t,n){typeof caches<`u`&&console.info';
 change('_next/static/edge-runtime-2qlPI4YG.js',needle,'import {env as ccEnv} from "cloudflare:workers";import {record as ccRecord} from "../../metrics.js";function t(e,t,n){ccRecord(ccEnv,e,t,n);typeof caches<`u`&&console.info');
 const cat='_next/static/catalog-server-DnPhcAvs.js';
 if(!mods.get(cat)?.includes('catalog_cache_revision')||!mods.get(cat).includes('X-CC-Revision')||!mods.get('_next/static/route-DdqK9U61.js')?.includes('cc-published-photos-v1'))throw Error("Catalog safeguards missing");
 return mods
}

export function adaptGrid(mods){
  if(mods.size!==225||!mods.has("cc-release.js"))throw Error("Unexpected release");
  for(const [key,from,to] of [
    ["_next/static/HomePage-ziaapbkl.js","initialCatalog:i}","initialCatalog:gridCatalog(i)}"],
    ["_next/static/page-CEMTc3WP.js","initialCatalog:i}","initialCatalog:gridCatalog(i)}"],
    ["_next/static/page-kJFlHxV7.js","initialCatalog:a?{...a,products:[]}","initialCatalog:a?{...gridCatalog(a),products:[]}"]
  ]){
    const file=mods.get(key);
    if(!file||file.split(from).length!==2)throw Error("Unrecognized page: "+key);
    mods.set(key,'import {gridCatalog} from "../../grid-catalog.js";\n'+file.replace(from,to));
  }
  return mods;
}
export function adaptRoot(mods){
 if(mods.size!==226||!mods.has("grid-catalog.js")||!mods.get('_next/static/layout-CP-Swm2_.js')?.includes('/cc-silk-19a.css'))throw Error("Unknown baseline");
 const key='_next/static/worker-entry-_JldUzuT.js',src=mods.get(key);
 const head='function G1({children:e}){return(0,Z.jsxs)(`html`,{lang:`ar-u-nu-latn`,dir:`rtl`,children:[(0,Z.jsxs)(`head`,{children:[';
 if(!src||src.split(head).length!==2||src.includes('/cc-silk-19a.css'))throw Error('Unexpected root layout');
 mods.set(key,src.replace(head,()=>head+'(0,Z.jsx)(`link`,{rel:`stylesheet`,href:`/cc-silk-19a.css`}),'));
 return mods
}

export function adaptEdges(mods){
 if(mods.size!==226||!mods.get('silk-assets.js')?.includes('cc-silk-19a-still.svg'))throw Error("Unexpected baseline");
 for(const key of ['_next/static/layout-CP-Swm2_.js','_next/static/worker-entry-_JldUzuT.js']){
  const file=mods.get(key),needle='href:`/cc-silk-19a.css`';
  if(!file||file.split(needle).length!==2)throw Error('Unexpected stylesheet in '+key);
  mods.set(key,file.replace(needle,'href:`/cc-silk-19a.css?v=2`'))
 }
 return mods
}

export function adaptVertical(mods){
 if(mods.size!==226||!mods.get('silk-assets.js')?.includes('cc-silk-19a-still.svg'))throw Error('Unexpected release');
 for(const key of ['_next/static/layout-CP-Swm2_.js','_next/static/worker-entry-_JldUzuT.js']){
  const file=mods.get(key),needle='href:`/cc-silk-19a.css?v=2`';
  if(!file||file.split(needle).length!==2)throw Error('Unexpected stylesheet in '+key);
  mods.set(key,file.replace(needle,'href:`/cc-silk-19a.css?v=3`'))
 }
 return mods
}

export function adaptWalk(mods){
 if(mods.size!==226||!mods.get('silk-assets.js')?.includes('cc-silk-19a.svg?v=')||!mods.has('cc-release.js'))throw Error('Unexpected release');
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='(0,f.jsx)(d,{locale:t,initialCatalog:gridCatalog(i)})';
 if(!file||file.split(needle).length!==2||file.includes('cc-walk-1.mjs'))throw Error('Unexpected home page');
 mods.set(key,file.replace(needle,needle+',(0,f.jsx)(`script`,{type:`module`,async:!0,src:`/cc-walk-1.mjs`})'));
 return mods
}

export function adaptStart(mods){
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='src:`/cc-walk-1.mjs`';
 if(mods.size!==226||!file||file.split(needle).length!==2)throw Error('Unexpected home page');
 mods.set(key,file.replace(needle,'src:`/cc-walk-1.mjs?v=2`'));
 return mods
}

export function adaptHydration(mods){
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='src:`/cc-walk-1.mjs?v=2`';
 if(mods.size!==226||!file||file.split(needle).length!==2)throw Error('Unexpected home page');
 mods.set(key,file.replace(needle,'src:`/cc-walk-1.mjs?v=3`'));
 return mods
}

export function adaptEndless(mods){
 if(mods.size!==226||!mods.has('grid-catalog.js')||!mods.has('cc-release.js'))throw Error('Unexpected release');
 for(const key of ['_next/static/layout-CP-Swm2_.js','_next/static/worker-entry-_JldUzuT.js','_next/static/HomePage-ziaapbkl.js']){
  const file=mods.get(key),needle=key.includes('HomePage')?'src:`/cc-walk-1.mjs?v=3`':'href:`/cc-silk-19a.css?v=3`';
  if(!file||file.split(needle).length!==2)throw Error('Unexpected home or layout module: '+key);
  mods.set(key,file.replace(needle,needle.replace('?v=3','?v=4')));
 }
 return mods;
}

export function adaptFullHero(mods){
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='src:`/cc-walk-1.mjs?v=4`';
 if(mods.size!==226||!mods.has('grid-catalog.js')||!file||file.split(needle).length!==2)throw Error('Unexpected release');
 mods.set(key,file.replace(needle,'src:`/cc-walk-1.mjs?v=5`'));
 return mods
}

export function adaptUnifiedStreet(mods){
 const key='_next/static/HomePage-ziaapbkl.js',file=mods.get(key);
 const needle='src:`/cc-walk-1.mjs?v=6`';
 if(mods.size!==226||!mods.has('grid-catalog.js')||!file||file.split(needle).length!==2)throw Error('Unexpected release');
 mods.set(key,file.replace(needle,'src:`/cc-walk-1.mjs?v=7`'));
 return mods
}
