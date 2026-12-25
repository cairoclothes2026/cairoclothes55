// Run after build:vinext. Inputs are the three corresponding public entry
// chunks, page registration chunk and three SSR modules of v16.1.
import {readFileSync as read, readdirSync as ls,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {components17,client17,rebase17,resolveClient17} from './adapt-browse.mjs';
import assert from 'node:assert/strict';
const [prev,out]=process.argv.slice(2);
if(!prev||!out) throw Error('Expected previous UI directory and output file');
const root=resolve('.cloudflare/output/v0/workers/default');
const dirs=[root+'/bundle/ssr/_next/static',root+'/assets/_next/static/chunks'];
const ssr={},assets={};
const get=(dir,f)=>read(resolve(dir,f),'utf8').replaceAll('\r\n','\n');
for (const [name,oldServer,oldClient,marker] of components17) {
  for (const [i,dir] of dirs.entries()){
    const hits=ls(dir).filter(f=>f.endsWith('.js')&&get(dir,f).includes(marker));
    assert.equal(hits.length,1,name+' '+marker);
    const production=get(prev,i?oldClient:oldServer);
    const file=rebase17(get(dir,hits[0]),production,!!i);
    if(name==='Discovery'){
      assert.ok(file.includes('ccu-trigger')&&file.includes('cc-mobile-categories')&&!file.includes('cc-strip-row'));
      if(i)assert.ok(file.includes('9e2bee8d70ed')&&file.includes(client17['DHdL7cBl.js']));
    }
    if(i)assets[client17[oldClient]]=file;
    else ssr['ssr/_next/static/'+oldServer]=file;
  }
}
assets[client17['DIsdgCII.js']]=resolveClient17(get(prev,'DIsdgCII.js'));
assert.ok(assets[client17['DIsdgCII.js']].includes(client17['BiJNbcgn.js']));
for (const file of ls('public').filter(n=>/^cc-[\w-]+-17\.(css|mjs|webp)$/.test(n)))
  assets['/'+file]=file.endsWith('.webp')?read('public/'+file,'base64'):get('public',file);
assert.equal(Object.keys(assets).length,15);
writeFileSync(out,JSON.stringify({assets,ssr,client:client17,metadata:JSON.parse(get('ops/silk-19','worker-metadata.json'))}));
console.log('Prepared 3 server components and',Object.keys(assets).length,'UI assets from the Vinext build.');
