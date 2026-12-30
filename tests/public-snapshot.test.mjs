import assert from 'node:assert/strict';
import test from 'node:test';
import { expired, publicCatalog } from '../ops/silk-19/public-snapshot.mjs';

test('snapshot rotation keeps the latest seven days and one per week for four weeks, ignoring foreign names',()=>{
  const files=Array.from({length:42},(_,i)=>'cc-public-'+new Date(Date.UTC(2026,2,29-i)).toISOString().slice(0,10)+'-aaaaaaaaaaaa.dpapi');
  const old=expired([...files,'personal.zip','README','cc-public-2026-02-31-111111111111.dpapi']);
  assert.deepEqual(files.filter(f=>!old.includes(f)),[...files.slice(0,7),files[7],files[14],files[21]]);
  assert.ok(old.every(f=>files.includes(f)));
});

test('public snapshot only visits anonymous product and store entries and keeps both languages',async()=>{
  const origin='https://cairoclothes.com';
  const map=path=>'<loc>'+origin+path+'</loc>';
  const record=type=>'<script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':type,name:'Test',offers:{price:100}}]})+'</script>';
  const pages=new Map([
    ['/sitemap.xml',map('/sitemap/products-1.xml')+map('/sitemap/stores-1.xml')+map('/sitemap/pages.xml')],
    ['/sitemap/products-1.xml',map('/ar/products/a')+map('/en/products/a')],
    ['/sitemap/stores-1.xml',map('/ar/stores/b')],
    ...['ar','en'].flatMap(l=>[['/'+l+'/products/a',record('Product')],['/'+l+'/stores/b',record('ClothingStore')]])
  ]);
  const visit=async(url,options)=>{
    assert.equal(new URL(url).origin,origin);
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.ok(!options.headers && !options.body && !options.method);
    const path=new URL(url).pathname;
    assert.ok(pages.has(path));
    return new Response(pages.get(path));
  };
  assert.equal((await publicCatalog(visit)).length,4);
  pages.set('/en/stores/b','no catalog');
  await assert.rejects(publicCatalog(visit),/Missing public entry/);
  pages.set('/sitemap/products-1.xml',map('/ar/account'));
  await assert.rejects(publicCatalog(visit));
});