import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const raw=src('./cc-release.js');
const png='/cairo-clothes-hanger.png',ico='/favicon.ico';
const readAsset=route=>readFileSync(new URL('../../public'+route,import.meta.url)).toString('base64');
const assets=Object.fromEntries([png,ico].map(route=>[route,readAsset(route)]));
const site=Function('app','artwork',raw.slice(raw.indexOf('function staticArt')).replace('export default storefront;','return storefront;'))({},assets);
const paths=[png,ico,'/cairo-clothes-shirt.png','/cairo-clothes-mark.png','/favicon.png','/icon.png','/apple-icon.png','/apple-touch-icon.png'];
for(const url of paths){
  assert.ok(readAsset(url)===assets[url===ico?ico:png], 'Stale public icon: '+url);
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

// Opt in only after deployment. The public edge may redirect legacy /favicon.ico
// before the Worker sees it. The advertised PNG must respond directly.
if(process.argv.includes('--live')){
  const origin='https://cairoclothes.com';
  async function get(path){
    const res=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
    assert.doesNotMatch(res.headers.get('x-robots-tag')??'',/noindex|noimageindex|none/i,path);
    if(path===ico&&[301,308].includes(res.status)){
      const target=new URL(res.headers.get('location'),origin);
      assert.equal(target.origin,origin);
      assert.ok(paths.includes(target.pathname)&&target.pathname!==ico&&!target.search, 'Unexpected icon redirect: '+target);
      await res.body?.cancel();
      return get(target.pathname);
    }
    assert.equal(res.status,200,path);
    return res;
  }
  const home=await (await get('/')).text();
  const head=home.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]??'';
  const links=head.match(/<link\b[^>]*\brel="(?:shortcut icon|icon|apple-touch-icon)"[^>]*>/gi)??[];
  assert.ok(links.some(tag=>tag.includes('rel="icon"')&&tag.includes('sizes="384x384"')), 'Missing search icon in initial HTML head');
  for(const tag of links)assert.ok(tag.includes('href="'+png+'"'), 'Unexpected icon: '+tag);
  assert.ok(home.includes('"logo":"'+origin+png+'"'), 'Organization logo does not match the favicon');
  assert.doesNotMatch(head,/<meta\b[^>]*name="(?:robots|googlebot)"[^>]*content="[^"]*(?:noindex|none)/i);
  for(const path of paths){
    const res=await get(path);
    const actual=new URL(res.url).pathname;
    assert.equal(res.headers.get('content-type')?.split(';')[0],actual===ico?'image/x-icon':'image/png',path);
    const bytes=Buffer.from(await res.arrayBuffer());
    assert.ok(bytes.toString('base64')===assets[actual===ico?ico:png], 'Stale public response: '+path);
  }
  console.log('Verified public homepage head, Organization logo and 8 icon responses against the release artwork.');
}
