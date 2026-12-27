// Run after build:vinext. Arguments: pinned release inventory JSON, read-only
// client/merchant module snapshot directory, and output JSON (outside Git).
import fs from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const [inventory, snapshot, output] = process.argv.slice(2);
const read = f => fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
const deployed = JSON.parse(read(inventory));
const original = f => read(join(snapshot,f));
const build = '.cloudflare/output/v0/workers/default/';
const client = build+'assets/_next/static/chunks/';
const server = build+'bundle/';
const manifest = JSON.parse(read(server+'__vite_rsc_assets_manifest.js').slice(15));
const chunk = '/_next/static/chunks/';
const urls = {}, ssr = {}, assets = {}, merchant = [];
const clean = s => s.replace(/\n\/\/# sourceMappingURL=.*$/m,'').trimEnd()+'\n';
function find(dir, test) {
  const matches = fs.readdirSync(dir).filter(k=>k.endsWith('.js') && test(k));
  assert.equal(matches.length,1,matches.join());
  return read(join(dir,matches[0]));
}
const signature = /import(\{[^{};]+\})from"([^"]+)";/g;
const contracts = code => [...code.matchAll(signature)];
const exportsOf = group => group.replace(/ as [\w$]+/g,'');
const stem = s => s.replace(/-.{8}\.js$/,'.js');
function rebase(code, prev, browser, directory=false) {
  const prior = contracts(prev);
  let i=0;
  const paths = browser
    ? ['./D1LBcbs1.js','./4hEjX4jY.js','./DsgDMbGi.js','./C2BaK-iH.js','./DHdL7cBl.js','./D77FYzEy.js','./CP74unfj.js','./C80rApl9.js']
    : ['./rolldown-runtime-BLXQ4ufn.js','../../index.js','./home-path-CK23_6GC.js','./home-Dcvja-1a.js','./PageBrand-BwtBPayJ.js','./CatalogImage-D9E7jFE9.js','./catalog-client-BD0ojsu9.js'];
  const linked = code.replace(signature,(_,names,file)=>{
    if (!directory) assert.equal(exportsOf(names),exportsOf(prior[i][1]),file);
    const path = directory ? paths[i] : prior[i][2];
    if (!browser) assert.equal(stem(file),stem(path));
    i++;
    return 'import'+names+'from"'+path+'";';
  });
  assert.equal(i,directory?paths.length:prior.length);
  assert(!linked.includes('cc-mobile-notifications'));
  assert(!linked.includes('garment-credits.txt'));
  assert(!linked.includes('import(') || linked.includes(browser?'./CCB6h1pe.js':'./ComparisonPanel-CumrWCnR.js'));
  return clean(linked);
}
const slot = (code, start, end) => {
  const i=code.indexOf(start), j=code.indexOf(end,i);
  assert(i>=0 && j>i && code.lastIndexOf(start)===i,start);
  return code.slice(i,j);
};
// Keep the deployed off-thread photo processor. Replace just the signed-out
// header and size picker using the newly compiled JSX and original bindings.
function adaptMerchant(code, fresh, browser) {
  const name = browser?'Oe':'De';
  const jsx = s=>s.replaceAll('(0,y.jsx','(0,T.jsx');
  const header = jsx(slot(fresh,'(0,y.jsxs)(`header`,{className:`cc-merchant-bar`','(0,y.jsx)(`p`,{children:Z(`استخدم صفحة الدخول'));
  const sizes = jsx(slot(fresh,'(0,y.jsxs)(`fieldset`,{className:`merchant-size-picker`','(0,y.jsx)(`div`,{className:`garment-fields`')).replace(/\bx\./g,name+'.');
  const from = 'يظل السعر الأصلي محفوظًا، ويُحسب السعر بعد الخصم تلقائيًا.`,`The original price stays unchanged; the discounted price is calculated automatically.';
  const to = 'يُقرّب سعر البيع بعد الخصم إلى أقرب 50 جنيهًا. أقل سعر موجب 50 جنيهًا.`,`Sale prices are rounded to the nearest 50 EGP after discount. The minimum positive price is 50 EGP.';
  assert(fresh.includes(to) && read('public/cc-price-13.mjs').includes(to.split('`')[0]));
  const changes = [
    [from,to],
    ['`3XL`,`4XL`]','`3XL`,`4XL`,`5XL+`]'],
    [slot(code,'(0,T.jsxs)(`header`,{className:`onboarding-header`','(0,T.jsx)(`p`,{children:Z(`استخدم صفحة الدخول'),browser?header.replaceAll('n?`','t?`'):header],
    [slot(code,'(0,T.jsxs)(`fieldset`,{className:`merchant-size-picker`','(0,T.jsx)(`div`,{className:`garment-fields`'),sizes],
  ];
  assert(changes.at(-1)[0].includes(name+'.map(') && sizes.includes(name+'.map('));
  assert(code.includes('dir:'+(browser?'t':'n')+'?`rtl`:`ltr`') && code.includes('product-photo-worker.js'));
  if(!browser) merchant.push(...changes);
  for(const [from,to] of changes) {
    assert.equal(code.split(from).length,2);
    code=code.replace(from,()=>to);
  }
  return clean(code);
}
const units = [
  ['AccountPortal','95add3d5f1c5','portal'],
  ['OnlineStoresPreview','ae4403a3f8f0','online'],
  ['StoreDirectory','96a82c3ec7e3','directory'],
  ['StoreOnboarding','6a5cc4a150b4','onboarding'],
  ['StoreProductManager','b48a46aa30fd','manager'],
  ['Discovery','9e2bee8d70ed','discovery'],
  ['StorefrontFooter',null,'footer']
];
for(const [name,id,label] of units) {
  const folder = 'ssr/_next/static/';
  const key = Object.keys(deployed.files).find(k=>k.startsWith(folder+name+'-'));
  const fresh = find(server+folder,f=>f.startsWith(name+'-'));
  const prev = id ? deployed.manifest.clientReferenceDeps[id].js[0] : chunk+'BnRHiNkN.js';
  const prior = original(prev.split('/').at(-1).split('?')[0]);
  const path = label==='discovery'?'/cc-discovery-17.mjs':'/cc-'+label+'-18.mjs';
  urls[prev] = label==='discovery'?path+'?v=5':path;
  if (label==='manager') {
    const tested = adaptMerchant(original(key.split('/').at(-1)),fresh,false);
    assert(tested.includes('cc-merchant-heading'));
    assets[path] = adaptMerchant(prior,fresh,true);
  } else {
    const compiled = id ? read(build+'assets'+manifest.clientReferenceDeps[id].js[0])
      : find(client,f=>read(client+f).includes('cc-site-foot'));
    ssr[key] = rebase(fresh,deployed.files[key][1],false,label==='directory');
    assets[path] = rebase(compiled,prior,true,label==='directory');
  }
}
for(const [source,target] of [
  [chunk+'D09CiB5b.js','/cc-not-found-18.mjs'],
  [chunk+'BhRJptiF.js','/cc-foot-entry-18.mjs'],
  ['/cc-pagenav-17.mjs?v=2','/cc-pagenav-17.mjs?v=3'],
  ['/cc-pagelinks-17.mjs?v=2','/cc-pagelinks-17.mjs?v=3'],
  ['/cc-sections-17.mjs?v=3','/cc-sections-17.mjs?v=4']
]) {
  urls[source] = target;
  assets[target.split('?')[0]] = clean(original(source.split('/').at(-1).split('?')[0]));
}
for(const [file,body] of Object.entries(assets)) {
  let code=body.replace(/(from"|import"|import\(\x60)\.\/([\w-]+\.js)/g,(_,p,n)=>p+chunk+n);
  for(const [prev,url] of Object.entries(urls)) code=code.replaceAll(prev,url);
  assets[file] = code.replaceAll(chunk+'DHdL7cBl.js','/cc-sections-17.mjs?v=4')
    .replaceAll(chunk+'BiJNbcgn.js','/cc-pagenav-17.mjs?v=3');
}
// Match the server page's local import bindings. Production names for the
// server exports differ from those emitted by a standalone build.
function header(s) {return s.slice(0,s.indexOf('var '));}
function locals(s) {
  return contracts(header(s)).map(([,names,file])=>
    [stem(file).replace(/~[a-z\d]{8}\.js$/,'.js'), names.slice(1,-1).split(',').map(n=>n.split(' as ').at(-1))]);
}
for (const [name, marker] of [
  ['page-kJFlHxV7.js','دليل محلات الملابس في القاهرة'],
  ['page-D_547vxQ.js','قم بإنشاء صفحة لمحلك'],
  ['page-DvYoe5Ei.js','ملابس في ${u}'],
  ['CategoryPage-BH6mnvXe.js',null],
]) {
  const key = '_next/static/'+name;
  const code = find(server+'_next/static/',f=>marker
    ? f.startsWith('page-') && read(server+'_next/static/'+f).includes(marker)
    : f.startsWith('CategoryPage-'));
  const previous = deployed.server[key];
  assert.deepEqual(locals(code),locals(previous));
  let patched = header(previous) + code.slice(header(code).length);
  if (name==='page-kJFlHxV7.js') {
    assert(patched.includes('let a=await r();return') && patched.includes('inventory:a?c(a.products)'));
    patched = patched.replace('let a=await r();return','let a=await r();if(a)a=gridCatalog(a);return');
  }
  ssr[key]=clean(patched);
}
ssr['guard.js']=read('ops/silk-19/guard.js');
for(const name of ['cc-interface-17.css','cc-interface-17.mjs','cc-nav-17.mjs']) assets['/'+name]=read('public/'+name);
for(const [name,code] of Object.entries({...ssr,...assets})) {
  if(name.endsWith('.css'))continue;
  const result=spawnSync(process.execPath,['--input-type=module','--check'],{input:code,encoding:'utf8'});
  assert.equal(result.status,0,name+' '+result.stderr?.slice(-400));
}
fs.writeFileSync(output,JSON.stringify({urls,ssr,assets,merchant}));
console.log('Ready:',Object.keys(assets).length,'assets,',Object.keys(ssr).length,'modules and',merchant.length,'merchant changes');
