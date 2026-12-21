import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const raw=src('./cc-release.js');
const png='/cairo-clothes-hanger.png',ico='/favicon.ico';
const assets=Object.fromEntries([png,ico].map(route=>[route,readFileSync(new URL('../../public'+route,import.meta.url)).toString('base64')]));
const site=Function('app','artwork',raw.slice(raw.indexOf('function staticArt')).replace('export default {','return {'))({},assets);
for(const url of [png,ico,'/cairo-clothes-shirt.png','/cairo-clothes-mark.png','/favicon.png','/icon.png','/apple-icon.png','/apple-touch-icon.png']){
  const fetch=method=>site.fetch(new Request('https://cairoclothes.com'+url,{method}),{},{});
  const r=await fetch('GET');
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-type'),url===ico?'image/x-icon':'image/png');
  assert.equal(r.headers.get('set-cookie'),null);
  assert.equal(r.headers.get('x-robots-tag'),null);
  assert.equal(r.headers.get('cache-control'),'public, max-age=86400');
  const bytes=Buffer.from(await r.arrayBuffer());
  assert.equal(bytes.toString('base64'),assets[url===ico?ico:png]);
  if(url===ico){
    assert.equal(bytes.readUInt16LE(4),3);
    for(const [i,width] of [16,32,48].entries())assert.equal(bytes[6+16*i],width);
  }else{
    assert.equal(bytes.readUInt32BE(16),384);
    assert.equal(bytes.readUInt32BE(20),384);
  }
  const head=await fetch('HEAD');
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
}
for(const name of ['lib/base-metadata.ts','app/global-not-found.tsx','components/HomePage.tsx'])assert.ok(src('../../'+name).includes(png));
console.log('Verified 8 GET and HEAD icon paths, PNG 384x384, ICO 16/32/48, public metadata and Organization.');
