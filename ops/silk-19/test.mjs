import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,copyFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'cc-silk-test-'));
try {
const write=(file,data)=>writeFileSync(join(dir,file),data);
write('package.json','{"type":"module"}');
write('index.js',`export default {async fetch(req,env){return new URL(req.url).pathname==="/ar"?new Response("test",{headers:{"Content-Type":"text/html"}}):Response.json({product:{id:"ff16602e-9005-4fdd-87be-c77cf88fb256",images:["not sent"]}},{status:env.status})}}`);
const assets=["cc-silk-19a.css","cc-silk-19a.svg","cc-silk-19a-still.svg"];
const svg=readFileSync(new URL('../../public/cc-silk-19a.svg',import.meta.url),'utf8');
const xs=svg.match(/<animateTransform[^>]+values="([^"]+)"/)[1].split(';').map(Number);
assert.equal(xs.length,480*2.3);
assert.match(svg,/dur="2.3s" calcMode="discrete" fill="freeze"/);
for(const [i,x] of xs.entries()) assert.ok(Math.abs(x+10*Math.cos(Math.PI*i/(xs.length-1)))<.00001);
assert.doesNotMatch(svg,/indefinite|repeatCount/);
assert.equal(xs[0],-10);
assert.equal(xs.at(-1),10);
for(const name of assets.slice(1)){
  const lines=[...readFileSync(new URL('../../public/'+name,import.meta.url),'utf8').matchAll(/<path d="([^"]+)"/g)];
  assert.equal(lines.length,11);
  for(const [,d] of lines)assert.match(d,/^M\d+ -2V306$/);
}
const walk=readFileSync(new URL('../../public/cc-walk-1.mjs',import.meta.url),'utf8');
const street=readFileSync(new URL('../../public/cc-street-1.webp',import.meta.url));
assert.equal(street.toString('ascii',8,12),'WEBP');
assert.match(walk,/prefers-reduced-motion/);
assert.ok(walk.includes("getPropertyValue('--mobile-toolbar-height')"));
assert.ok(walk.includes("stopAt=paused?time:null"));
assert.ok(walk.includes("document.addEventListener('DOMContentLoaded',start"));
assert.ok(walk.includes('watcher.observe(document,'));
assert.ok(walk.includes("const phase=scenePhase(seconds);"));
assert.ok(walk.includes("gl.enable(gl.DEPTH_TEST)"));
assert.ok(walk.includes("hero.style.setProperty('--cc-hero-shade'"));
write('pose.mjs',walk.slice(walk.indexOf('const footPath='),walk.indexOf('function buildScene('))+'\nexport {legPose,scenePhase,streetCamera};');
const {legPose,scenePhase,streetCamera}=await import(pathToFileURL(join(dir,'pose.mjs')).href);
// Both halves must use the same interpolated texture coordinates.
assert.ok(walk.includes('uv=streetView.xy+uv*streetView.z;'));
assert.ok(walk.includes('gl.uniform3fv(streetView,streetCamera(phase));'));
assert.doesNotMatch(walk,/fract\(|avenue\(|streetSample\(/);
const ticks=32*480;
let previousView=streetCamera(scenePhase(0));
for(let i=0;i<=ticks;i++) {
  const t=(i+0.5)/480;
  const camera=streetCamera(scenePhase(t));
  const [x,y,span]=camera;
  assert.ok(span>.89 && x>0 && y>0 && x+span<1 && y+span<1);
  assert.ok(camera.every((v,k)=>Math.abs(v-previousView[k])<.0001));
  previousView=camera;
  assert.ok(Math.abs(scenePhase(t)-(i%ticks)*2*Math.PI/ticks)<1e-10);
}
assert.deepEqual(previousView,streetCamera(scenePhase(0)));
assert.equal(scenePhase(32),scenePhase(0));
assert.ok(Math.abs(scenePhase(16)-Math.PI)<1e-10);
for(let id=3;id<=8;id++){
  const [upper,lower]=id<=4?[205,194]:id<=6?[202,191]:[159,151];
  const count=id<=4?13:id<=6?14:16;
  let prev=legPose(0,id);
  for(let i=1;i<=ticks;i++){
    const pose=legPose(scenePhase((i+0.5)/480)*count,id);
    const [y,z,a,b]=pose;
    assert.ok(Math.abs(Math.hypot(y,z)-upper)<1e-5 && Math.abs(Math.hypot(a-y,b-z)-lower)<1e-5);
    assert.ok(pose.every((n,k)=>Math.abs(n-prev[k])<2.25));
    prev=pose;
  }
  assert.ok(legPose(0,id).every((n,k)=>Math.abs(n-prev[k])<1e-5));
}
write('silk-assets.js','export default '+JSON.stringify({...Object.fromEntries(assets.map(name=>['/'+name,readFileSync(new URL('../../public/'+name,import.meta.url),'utf8')])), '/cc-walk-1.mjs':walk, '/cc-street-1.webp':street.toString('base64')}));
for (const key of ['cc-release.js','metrics.js','grid-catalog.js','consumer.js','public-route.js','public-telemetry.js','photo-alerts.js'])copyFileSync(new URL(key,import.meta.url),join(dir,key));
write('verify.mjs',"import assert from \"node:assert/strict\";\nimport web from \"./cc-release.js\";\nimport {gridCatalog} from \"./grid-catalog.js\";\nimport worker from \"./consumer.js\";\nconst allowed=\"ff16602e-9005-4fdd-87be-c77cf88fb256\", url=\"https://cairoclothes.com\";\nconst metrics=[],sent=[],tasks=[];\nlet env={CC_PERF:{writeDataPoint:p=>metrics.push(p)},PHOTO_JOBS:{send:async b=>sent.push(b)}};\nlet status=200;\nfunction request(path,method='GET'){return web.fetch(new Request(url+path,{method}),env,{waitUntil:p=>tasks.push(p)})}\nfor(const path of [\"/cc-silk-19a.css\",\"/cc-silk-19a.svg\",\"/cc-silk-19a-still.svg\"]){\n  assert.equal((await request(path)).status,200);assert.equal((await request(path+\"?v=4\")).status,200);assert.equal(await(await request(path,\"HEAD\")).text(),\"\");\n}\nfor(const [name,mime] of [['/cc-walk-1.mjs','text/javascript'],['/cc-street-1.webp','image/webp']]){const r=await request(name);assert.equal(r.status,200);assert.ok(r.headers.get('content-type').startsWith(mime));assert.ok((await r.arrayBuffer()).byteLength>5000);assert.equal(await(await request(name,'HEAD')).text(),'')}\nlet page=await request(\"/ar\");assert.match(page.headers.get(\"Server-Timing\"),/app;dur=/);\nfor(let [method,code] of [['GET',200],['POST',403],['PATCH',409],['DELETE',200],['POST',201],['PATCH',200]]){\n env.status=code;let response=await request('/api/merchant/products',method);\n assert.equal(response.status,code);assert.equal((await response.json()).product.id,allowed)\n}\nawait Promise.all(tasks);assert.deepEqual(sent,[{id:allowed},{id:allowed}]);\nlet ack=0,retry=0;\nconst msg=id=>({body:{id},ack(){ack++},retry(){retry++},attempts:1});\nenv.STOREFRONT={async fetch(req){assert.equal(req.url,url+'/media/products/'+allowed);assert.equal(req.headers.get(\"Cookie\"),null);return new Response(\"validated content\",{status,headers:{'content-type':'image/webp','server-timing':'image;desc=\"miss\";dur=25'}})}};\nfor(status of [200,404,503])await worker.queue({messages:[msg(allowed)]},env);\nawait worker.queue({messages:[msg(\"https://example.com\"),msg(undefined)]},env);\nassert.equal(ack,4);assert.equal(retry,1);assert(!JSON.stringify(metrics).includes(allowed));console.log(\"Pass: static GET/HEAD, page timing, 6 save cases, 5 message cases and anonymous metrics\");\n\nconst storeId=\"11111111-1111-1111-1111-111111111111\";\nprocess.env.NEXT_PUBLIC_SUPABASE_URL=\x27https://mock.supabase.co\x27;const image=\"https://mock.supabase.co/storage/v1/object/public/product-images/\"+storeId+\"/\"+allowed+\".webp\";\nconst data={source:'database',products:[{id:allowed,storeId,image,price:25,available:false}],stores:[{id:storeId,image}]};\nlet g=gridCatalog(data);assert.equal(g.products[0].image,\"/images/cc-grid-\"+allowed+\".webp\");\nassert.equal(data.products[0].image,image);assert.equal(g.products[0].price,25);assert.equal(g.products[0].available,false);assert.equal(g.stores[0].image,g.products[0].image);\nassert.equal(gridCatalog({...data,source:\"demo\"}).products[0].image,image);\nassert.equal(gridCatalog({...data,products:[{...data.products[0],storeId:\"x\"}]}).products[0].image,image);\nassert.equal(gridCatalog({...data,products:[{...data.products[0],image:\"https://example.test/img.jpg\"}]}).products[0].image,\"https://example.test/img.jpg\");\nconsole.log(\"Pass: scoped image routing, original catalog preservation, signed-in data exclusion, invalid source and store mismatch\")");
await import(pathToFileURL(join(dir,'verify.mjs')).href);
}finally{rmSync(dir,{recursive:true,force:true})}
