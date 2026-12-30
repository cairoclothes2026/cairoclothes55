// Run from the project root after npm run build:vinext. Local workerd only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const dir = resolve('.cloudflare/output/v0/workers/default');
const root = resolve(dir, 'bundle');
const config = JSON.parse(readFileSync(resolve(dir, 'worker.config.json'), 'utf8'));
const archive = JSON.parse(readFileSync(new URL('./worker-metadata.json', import.meta.url), 'utf8'));
const names = Object.fromEntries(archive.bindings.map(b => [b.name, b]));
assert.equal(config.env.PHOTO_JOBS.type, 'queue');
assert.equal(config.env.PHOTO_JOBS.name, names.PHOTO_JOBS.queue_name);
assert.equal(config.env.CC_PERF.type, 'analytics-engine-dataset');
assert.equal(config.env.CC_PERF.name, names.CC_PERF.dataset);

const files = readdirSync(root, { recursive: true }).filter(f => f.endsWith('.js'));
const main = config.manifest.mainModule;
const bundle = files.map(f => readFileSync(resolve(root, f), 'utf8')).join('\n');
assert.ok(bundle.includes('z:ui:home:v1'), 'Workers campaign storage adapter missing');
for (const marker of ['PHOTO_JOBS', 'send_failed', 'CC_PERF', 'cc-grid-', 'cc-published-photos-v1', 'X-CC-Grid-Tag', 'product-write', 'script-src-attr']) {
  assert.ok(bundle.includes(marker), 'Missing ' + marker);
}
console.log('Present in built output: queue and analytics bindings, guarded entry, grid and image cache markers.');
for (const marker of ['catalog_cache_revision', 'X-CC-Revision', 'arrivals_recovered', 'z:latest:', 'recheck_queued', 'X-CC-First', 'edge_limit']) {
  assert.ok(bundle.includes(marker), 'Missing '+marker);
}

let outbound = 0, projections = 0;
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false,
  modulesRoot: root,
  modules: [main, ...files.filter(f => f !== main)].map(f => ({ type: 'ESModule', path: resolve(root, f) })),
  compatibilityDate: config.compatibilityDate,
  compatibilityFlags: config.compatibilityFlags,
  outboundService: req => {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/rest/v1/rpc/catalog_sitemap') {
      projections++;
      const data = url.searchParams.get('p_kind') === 'index'
        ? { pageSize: 1000, products: 1, stores: 0, locations: 0, categories: {} }
        : [{ id: 'smoke', changed: '2025-04-15' }];
      return Response.json(data);
    }
    outbound++;
    return new Response(null, { status: 503 });
  },
  serviceBindings: { ASSETS: () => new Response(null, { status: 404 }) },
  kvNamespaces: ['PHOTO_ALERTS'],
  queueProducers: { PHOTO_JOBS: 'local-photos' },
}));
try {
  const check = async (path, status, method = 'GET') => {
    const r = await mf.dispatchFetch('https://local.invalid' + path, { method, redirect: 'manual' });
    assert.equal(r.status, status, method + ' ' + path + ' returned ' + r.status);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    console.log(method, path, r.status);
    return r;
  };
  for (const path of ['/api/payments', '/api/webhooks/paymob', '/api/billing', '/api/checkout', '/ar/api/agents', '/api/mcp', '/en/api/mcp']) {
    await check(path, 404, 'POST');
  }
  await check('/api/merchant/products', 403, 'POST');
  await check('/api/admin/home-campaign', 403, 'POST');
  const timing = await mf.dispatchFetch('https://local.invalid/api/ui-timing', {method:'POST', headers:{
    Origin:'https://local.invalid', 'Content-Type':'application/json', 'X-CC-Screen':'mobile', 'X-CC-Metric':'INP','X-CC-Time':'180',
  }});
  assert.equal(timing.status,204);
  const css = await check('/cc-header-17.css?v=2', 200);
  assert.match(await css.text(), /cc-header-ink/);
  const film = await check('/cc-walk-22.webm', 200);
  assert.equal(film.headers.get('content-type'), 'video/webm');
  assert.ok(readFileSync('public/cc-walk-22.webm').equals(Buffer.from(await film.arrayBuffer())));
  const current = await check('/images/cc-walk-frame-22.webp', 200);
  const currentBytes = Buffer.from(await current.arrayBuffer());
  assert.ok(currentBytes.length > 1000);
  for (const file of ['cairo-shopping-hero.webp','cairo-shopping-hero-framed.webp','cairo-shopping-hero.png']) {
    const alias = await check('/images/'+file, 200);
    assert.equal(alias.headers.get('content-type'), 'image/webp');
    assert.ok(currentBytes.equals(Buffer.from(await alias.arrayBuffer())));
    assert.equal((await (await check('/images/'+file, 200, 'HEAD')).arrayBuffer()).byteLength, 0);
  }
  const icon = await check('/favicon.ico', 200, 'HEAD');
  assert.equal((await icon.arrayBuffer()).byteLength, 0);
  const page = await check('/ar/subscriptions', 200);
  const html = await page.text();
  assert.match(html, /معاينة قبل فتح الاشتراك/);
  const head = html.split('</head>')[0];
  for (const url of ['/cc-header-17.css?v=2','/cc-interface-17.css?v=6','/cc-strip-17.css?v=4']) {
    const tags = head.match(/<link\b[^>]+>/g) ?? [];
    assert.equal(tags.filter(tag => tag.includes('rel="stylesheet"') && tag.includes('href="'+url+'"')).length, 1, url);
  }
  assert.equal(page.headers.get('cache-control'), 'private, no-store');
  const index = await check('/sitemap.xml', 200);
  const xml = await index.text();
  assert.match(xml, /<sitemapindex\b/);
  if (projections) {
    assert.ok(xml.includes('/sitemap/products-1.xml'));
    const part = await check('/sitemap/products-1.xml', 200);
    assert.ok((await part.text()).includes('/ar/products/smoke'));
    assert.equal(projections, 2);
  } else {
    assert.ok(!xml.includes('<loc>'), 'No products without public indexing');
  }
  assert.equal(outbound, 0);
  console.log('PASS offline Worker smoke test. No external requests.');
} finally {
  await mf.dispose();
}
