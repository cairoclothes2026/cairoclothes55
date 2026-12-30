// Package a clean Vinext build when the existing ASSETS binding must be preserved.
// Include only generated public JS/CSS and the pinned static header tile. Never send maps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const root = '.cloudflare/output/v0/workers/default/';
const read = file => fs.readFileSync(file, 'utf8');
const config = JSON.parse(read(root+'worker.config.json'));
const main = config.manifest.mainModule;
function sources(folder, match) {
  return fs.readdirSync(root+folder,{ recursive:true })
    .map(f=>f.replaceAll('\\','/')).sort().filter(f=>match.test(f))
    .map(f=>[f,read(root+folder+f).replace(/^\/\/# sourceMappingURL=.*$/gm,'')]);
}
const modules = Object.fromEntries(sources('bundle/',/\.js$/));
const compiled = Object.values(modules).join('\n');
for(const marker of ['z:latest:', 'recheck_queued', 'X-CC-First', 'edge_limit', 'script-src-attr'])
  assert.ok(compiled.includes(marker), 'Worker build is missing ' + marker);
const chunks = Object.fromEntries(sources('assets/',/^_next\/static\/.*\.(js|css)$/).map(([k,v])=>['/'+k,v]));
assert.ok(modules[main] && Object.keys(chunks).length>10);
const entry = 'cc-entry-19.js';
modules[entry] = 'import app from "./'+main+'";\nconst files='+JSON.stringify(chunks)+';\n'+
  'export default {...app,fetch(req,env,ctx){const key=new URL(req.url).pathname;'+
  'if((req.method==="GET"||req.method==="HEAD")&&Object.hasOwn(files,key)){'+
  'const mime=key.endsWith(".css")?"text/css":"text/javascript";'+
  'return new Response(req.method==="HEAD"?null:files[key],{headers:{"Content-Type":mime+"; charset=utf-8",'+
  '"X-Content-Type-Options":"nosniff","Strict-Transport-Security":"max-age=31536000",'+
  '"Content-Security-Policy":"frame-ancestors \x27none\x27; base-uri \x27none\x27; object-src \x27none\x27",'+
  '"Cache-Control":"public, max-age=31536000, immutable"}})}return app.fetch(req,env,ctx)}};\n';
// Existing ASSETS owns /_next/static/* even when a new hash is missing.
// Route this build's browser files directly to our entry without rewriting
// relative imports of the server-side modules in bundle/_next/.
for (const key of ['vinext-client-assets.js','__vite_rsc_assets_manifest.js',entry]) {
  assert.ok(modules[key].includes('_next/static/'));
  modules[key]=modules[key].replaceAll('_next/static/','cc19/static/');
}
const destination=path.resolve(root,'prepared');
fs.mkdirSync(destination,{recursive:true});
const metadata = {...JSON.parse(read('ops/silk-19/worker-metadata.json')),main_module:entry};
const sha = text => createHash('sha256').update(text).digest('hex');
const manifest = Object.fromEntries(Object.entries(modules).map(([id,code])=>[id,sha(code)]));
const size = gzipSync(JSON.stringify(modules),{level:9}).length;
// Cloudflare counts the unpacked code since September 2026: 64 MiB on every plan.
assert.ok(Object.values(modules).reduce((sum,code)=>sum+Buffer.byteLength(code),0)<48*1024*1024);
fs.writeFileSync(path.join(destination,'modules.json'),JSON.stringify(modules));
const pinned = {};
if(process.argv.includes('--reuse-images')){
  const art=JSON.parse(read('ops/silk-19/silk-assets.js').trim().slice(15,-1));
  for(const [k,v] of Object.entries(art)){
    if(!/\.(ico|webp|png|webm|woff2)$/.test(k))continue;
    const names=Object.keys(modules).filter(id=>modules[id].includes(v));
    assert.equal(names.length,1,k);
    pinned[k]=sha(v);
    modules[names[0]]=modules[names[0]].replaceAll(v,'CC19_PINNED:'+k+';');
  }
}
const pack=gzipSync(JSON.stringify({metadata,modules,pinned,manifest}),{level:9}).toString('base64');
fs.writeFileSync(path.join(destination,'upload.b64'),pack);
console.log({modules:Object.keys(modules).length,chunks:Object.keys(chunks).length,size,pinned:Object.keys(pinned).length,encoded:pack.length});
