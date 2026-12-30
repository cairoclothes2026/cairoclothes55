// Anonymous, read-only browser sampling. JSON goes to stdout, labels only to stderr.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';

const site = 'https://cairoclothes.com';
const catalog = 'https://njngevsrmxecrpwfhzdx.supabase.co';
const groups = ['home','compare','filter','search','men','women','kids','directory','store','product','favoritesEntry'];
const metrics = ['readyMs','requests','bodyBytes','imageBytes','catalogReads','errors','unmeasured'];
let current = 'setup';

async function capture(origin, device) {
  const target = new URL(origin);
  const base = target.origin;
  assert(!target.username && !target.password && target.href === base + '/');
  assert(base === site || (target.hostname === '127.0.0.1' && target.protocol === 'http:'));
  assert(['mobile','wide'].includes(device));
  const require = createRequire(import.meta.url);
  const { chromium } = require(require.resolve('playwright', { paths: [
    process.cwd(), path.join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'),
  ] }));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const mobile = device === 'mobile';
  try {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 },
      hasTouch: mobile, isMobile: mobile, reducedMotion:'reduce', serviceWorkers:'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.setDefaultNavigationTimeout(27000);
    const rows = {}, samples = new WeakMap(), pending = new Set();
    const rpc = /^\/rest\/v1\/rpc\/(?:cc_discovery_page|catalog_page)$/;
    let blocked = 0;
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      const method = req.method(), read = ['GET','HEAD'].includes(method), p = url.pathname;
      if (method === 'POST' && (url.origin === base || url.origin === 'https://cloudflareinsights.com') &&
          /^\/(?:api\/ui-timing|cdn-cgi\/rum\/?)$/.test(p)) return route.fulfill({ status:204 });
      const data = url.origin === catalog;
      // Exclude the separate ratings service from this anonymous measurement.
      if (data && ['OPTIONS','POST'].includes(method) && p === '/rest/v1/rpc/read_listing_rating') {
        return route.fulfill({status:200, json:null, headers:{
          'Access-Control-Allow-Origin':base, 'Access-Control-Allow-Methods':'POST',
          'Access-Control-Allow-Headers':'*',
        }});
      }
      const catalogPage = method === 'POST' && url.origin === base && p === '/api/catalog/page' &&
        req.headers()['content-type'] === 'application/json';
      const allowed = catalogPage || (read && url.origin === base && !/^\/(?:api|auth)(?:\/|$)/.test(p)) ||
        (read && url.origin === 'https://static.cloudflareinsights.com' && p.startsWith('/beacon.min.js/')) ||
        (data && read && (/^\/rest\/v1\/(?:areas|stores|products|coupons|catalog_search_settings)$/.test(p) ||
          p.startsWith('/storage/v1/object/public/product-images/'))) ||
        (data && ['POST','OPTIONS'].includes(method) && rpc.test(p));
      if (!allowed) { blocked++; return route.abort(); }
      const sample = rows[current];
      sample.requests++;
      if (catalogPage || (data && p.startsWith('/rest/') && method !== 'OPTIONS')) sample.catalogReads++;
      samples.set(req, sample);
      return route.continue();
    });
    page.on('pageerror', () => rows[current].errors++);
    page.on('requestfailed', req => {
      const sample = samples.get(req);
      if (sample) sample.unmeasured++;
    });
    page.on('response', res => {
      const sample = samples.get(res.request());
      if (sample && res.status() >= 400) sample.errors++;
    });
    page.on('requestfinished', req => {
      const sample = samples.get(req);
      if (!sample) return;
      const job = req.sizes().then(({ responseBodySize: size }) => {
        if (!Number.isFinite(size) || size < 0) { sample.unmeasured++; return; }
        sample.bodyBytes += size;
        if (req.resourceType() === 'image') sample.imageBytes += size;
      }).catch(() => sample.unmeasured++).finally(() => pending.delete(job));
      pending.add(job);
    });
    async function measure(group, visit) {
      current = group;
      const sample = rows[group] = Object.fromEntries(metrics.map(key => [key, 0]));
      const start = performance.now();
      await visit();
      sample.readyMs = Math.round(performance.now() - start);
      await page.waitForLoadState('networkidle');
      await Promise.all([...pending]);
      assert.equal(blocked, 0);
      console.error('Measured', group);
    }
    const first = selector => page.locator(selector).first();
    const go = async (pathname, selector) => {
      const response = await page.goto(base + pathname, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      await first(selector).waitFor();
      assert.equal(new URL(page.url()).origin, base);
    };
    await measure('home', () => go('/', '.cc-grid .cc-price-tag'));
    const product = await first('.cc-grid .cc-product-image-link').getAttribute('href');
    const store = await first('.cc-grid .cc-store-line').getAttribute('href');
    assert(/^\/ar\/products\/[a-f0-9-]+$/.test(product) && /^\/ar\/stores\/[^/?#]+$/.test(store));
    await measure('compare', async () => {
      const controls = page.locator('.cc-grid .cc-compare-btn');
      await controls.nth(0).click();
      await controls.nth(1).click();
      await first('.cc-compare-go').click();
      await first('.cc-compare-panel').waitFor();
    });
    await page.keyboard.press('Escape');
    await first('.cc-compare-panel').waitFor({state:'detached'});
    const action = async fn => {
      const response = page.waitForResponse(res => {
        const url = new URL(res.url());
        return res.request().method() === 'POST' && ((url.origin === base && url.pathname === '/api/catalog/page') ||
          (url.origin === catalog && rpc.test(url.pathname)));
      });
      const [result] = await Promise.all([response, fn()]);
      assert.equal(result.status(),200);
      await result.finished();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    await measure('filter', () => action(() => first('#cc-price-order').selectOption('ascending')));
    await measure('search', () => action(async () => {
      const field = first('form[role="search"] input:visible');
      await field.fill('تيشرت');
      await field.press('Enter');
    }));
    for (const group of ['men','women','kids']) {
      await measure(group, () => go('/ar/' + group, '.cc-category-product-link'));
    }
    await measure('directory', () => go('/ar/stores', '.directory-card'));
    await measure('store', () => go(store, '.store-products .simple-product'));
    await measure('product', () => go(product, '.cc-product-page h1'));
    await measure('favoritesEntry', async () => {
      await go('/ar/favorites', 'main');
      await page.waitForURL(base + '/ar/login');
      await first('main').waitFor();
    });
    return { version:1, device, rows };
  } finally { await browser.close(); }
}

function compare(before, after) {
  const snapshots = [before, after].map(file => JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  const [a,b] = snapshots;
  assert(a.version === 1 && b.version === 1 && ['mobile','wide'].includes(a.device) && a.device === b.device);
  const delta = {};
  for (const group of groups) {
    delta[group] = {};
    for (const key of metrics) {
      const values = snapshots.map(data => data.rows[group][key]);
      assert(values.every(v => Number.isSafeInteger(v) && v >= 0));
      delta[group][key] = values[1] - values[0];
    }
  }
  return { device:a.device, delta };
}

try {
  const [command, x, y] = process.argv.slice(2);
  const result = command === '--compare' ? compare(x,y) : await capture(command, x ?? 'mobile');
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  // Playwright stacks can include routes, content and private machine paths.
  console.error('Measurement failed', current, error.name);
  process.exitCode = 1;
}
