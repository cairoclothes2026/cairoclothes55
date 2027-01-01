// Run only against an isolated, loopback preview. No sign-in, form submission or account reads.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const screens = {
  small: [320, 640], mobile: [390, 844], large: [430, 932], tablet: [768, 1024], wide: [1366, 850],
};
const engines = ['chromium', 'firefox', 'webkit'];
const catalog = 'https://njngevsrmxecrpwfhzdx.supabase.co';
const rpc = /^\/rest\/v1\/rpc\/(?:catalog_page|cc_discovery_page)$/;

export function previewOrigin(input) {
  const url = new URL(input);
  assert(url.origin + '/' === url.href && url.hostname === '127.0.0.1' && url.protocol === 'http:');
  return url.origin;
}

export function policy(base, href, method, type = '') {
  const url = new URL(href);
  if (url.username || url.password) return 'block';
  const read = ['GET', 'HEAD'].includes(method);
  const p = url.pathname;
  if (url.origin === base) {
    if (method === 'POST' && p === '/api/ui-timing') return 'discard';
    if (method === 'POST' && p === '/api/catalog/page' && !url.search && /^application\/json(;|$)/.test(type)) return 'read';
    if (read && !/^\/(?:api|auth)(\/|$)/.test(p)) return 'read';
  }
  if (url.origin === catalog) {
    if (read && (/^\/rest\/v1\/(?:areas|stores|products|coupons|catalog_search_settings)$/.test(p) ||
      p.startsWith('/storage/v1/object/public/product-images/'))) return 'read';
    if (['POST', 'OPTIONS'].includes(method) && rpc.test(p)) return 'read';
  }
  return 'block';
}

async function layout(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const root = document.documentElement;
    const problems = [];
    if (root.scrollWidth > root.clientWidth + 1) problems.push('page-overflow');
    for (const selector of ['.cc-about section a', '.cc-mobile-tabbar > a', '.persistent-dock > a',
      '.cc-grid .cc-compare-btn', '.cc-grid .cc-whatsapp', '.account-type-choices button']) {
      const seen = [];
      for (const el of document.querySelectorAll(selector)) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(el).visibility === 'hidden') continue;
        if (rect.left < -1 || rect.right > root.clientWidth + 1 ||
          (el.clientWidth && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2))) {
          problems.push('clipped ' + selector);
        }
        if (seen.some(r => r.right > rect.left + 1 && rect.right > r.left + 1 &&
          r.bottom > rect.top + 1 && rect.bottom > r.top + 1)) problems.push('overlap ' + selector);
        seen.push(rect);
      }
    }
    return [...new Set(problems)];
  });
}

// Keep snapshots about the interface, never the catalog, accounts or search terms.
async function visual(page, name, output, baseline) {
  const png = await page.screenshot({ animations: 'disabled', caret: 'hide', fullPage: true });
  if (output) await writeFile(path.join(output, name), png);
  if (!baseline) return;
  const sharp = createRequire(import.meta.url)('sharp');
  const pixels = buf => sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const expected = await pixels(await readFile(path.join(baseline, name)));
  const current = await pixels(png);
  assert.equal(current.info.width, expected.info.width);
  assert.equal(current.info.height, expected.info.height);
  assert.equal(current.info.channels, expected.info.channels);
  let changes = 0;
  for (let i = 0; i < current.data.length; i++) {
    if (Math.abs(current.data[i] - expected.data[i]) > 24) changes++;
  }
  assert(changes / current.data.length <= 0.005);
}

async function runCase(browser, { engine, screen, language, base, ci, output, baseline }) {
  const [width, height] = screens[screen];
  const name = [engine, screen, language].join('-');
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: width < 1000, isMobile: engine !== 'firefox' && width < 1000,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(25000);
  let stage = 'start';
  let errors = 0;
  const local = '/' + language;
  const first = selector => page.locator(selector).first();
  const checkLayout = async () => {
    const issues = await layout(page);
    if (issues.length) console.error(name, stage, issues.join(', '));
    assert.equal(issues.length, 0);
  };
  const go = async (pathname, selector) => {
    const response = await page.goto(base + pathname, { waitUntil: 'domcontentloaded' });
    assert.equal(response?.status(), 200);
    await first(selector).waitFor();
    assert.equal(new URL(page.url()).origin, base);
    assert.equal(await first('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr');
    assert.equal((await first('html').getAttribute('lang')).split('-')[0], language);
  };
  try {
    page.on('pageerror', () => errors++);
    page.on('response', response => {
      if (response.status() >= 400 && ['script', 'stylesheet', 'image', 'font'].includes(response.request().resourceType())) errors++;
    });
    await context.route('**/*', route => {
      const req = route.request();
      const action = policy(base, req.url(), req.method(), req.headers()['content-type']);
      if (action === 'read') return route.continue();
      if (action === 'discard') return route.fulfill({ status: 204 });
      errors++;
      return route.abort();
    });
    stage = 'about';
    await go(local + '/about', '.cc-about h1');
    assert.equal((await first('.cc-about h1').innerText()).trim(), language === 'ar' ? 'عن كايرو كلوثز' : 'About CAIRO CLOTHES');
    await first('.cc-about a[href="' + local + '/stores"]').waitFor();
    await first('.cc-about a[href="' + local + '/join-store"]').waitFor();
    await checkLayout();
    if (output || baseline) await visual(page, name + '-about.png', output, baseline);
    if (!ci) {
      stage = 'home';
      await go(language === 'ar' ? '/' : '/en', '.cc-grid .cc-price-tag');
      await first('.cc-grid .cc-compare-btn:enabled').waitFor();
      await first('#cc-price-order:enabled').waitFor();
      await checkLayout();
      stage = 'favourites';
      const heart = first('.cc-grid .cc-heart');
      for (const pressed of ['true', 'false']) {
        await heart.click();
        await first('.cc-grid .cc-heart[aria-pressed="' + pressed + '"]').waitFor();
        assert.equal(await heart.getAttribute('aria-pressed'), pressed);
      }
      stage = 'comparison';
      const buttons = page.locator('.cc-grid .cc-compare-btn');
      for (let i = 0; i < 3; i++) await buttons.nth(i).click();
      await first('.cc-grid .cc-compare-btn:disabled').waitFor({ state: 'attached' });
      assert(await buttons.nth(3).isDisabled());
      await first('.cc-compare-go').click();
      await first('.cc-compare-panel').waitFor();
      assert.equal(await page.locator('.cc-compare-panel th[scope="col"]').count(), 3);
      stage = 'contact';
      assert.equal(await page.locator('.cc-compare-panel .cc-whatsapp, .cc-compare-panel .cc-whatsapp-unavailable').count(), 3);
      for (const link of await page.locator('.cc-compare-panel a.cc-whatsapp[href^="https://wa.me/"]').all()) {
        assert.equal(await link.getAttribute('target'), '_blank');
        const message = new URL(await link.getAttribute('href')).searchParams.get('text');
        assert(message.includes('https://cairoclothes.com' + local + '/products/'));
      }
      stage = 'clear-comparison';
      await first('.cc-compare-go').press('Escape');
      await first('.cc-compare-panel').waitFor({ state: 'detached' });
      await first('.cc-compare-bar .cc-icon-btn').press('Enter');
      await first('.cc-compare-bar').waitFor({ state: 'detached' });
      stage = 'sort';
      const update = async action => {
        const [response] = await Promise.all([page.waitForResponse(res => {
          const u = new URL(res.url());
          return res.request().method() === 'POST' &&
            ((u.origin === base && u.pathname === '/api/catalog/page') || (u.origin === catalog && rpc.test(u.pathname)));
        }), action()]);
        assert.equal(response.status(), 200);
        await response.finished();
      };
      await update(() => first('#cc-price-order').selectOption('ascending'));
      stage = 'search';
      const field = first('form[role="search"] input[type="search"]:visible');
      await field.fill(language === 'ar' ? 'تيشرت' : 'shirt');
      await update(() => field.press('Enter'));
      stage = 'login';
      await go(local + '/login', 'input[autocomplete="current-password"]');
      assert(await first('input[type="email"]').evaluate(el => el.required && !el.checkValidity()));
      await go(local + '/forgot-password', 'input[name="email"]');
      stage = 'registration';
      await go(local + '/register', '.account-type-choices');
      // The server markup is visible before the account choice handlers hydrate.
      await page.waitForLoadState('networkidle');
      await checkLayout();
      const types = page.locator('.account-type-choices button');
      stage = 'shopper-form';
      await types.first().press('Enter');
      await first('input[autocomplete="new-password"]').waitFor();
      assert.equal(await page.locator('[autocomplete="new-password"]').count(), 2);
      await first('.account-back-button').press('Enter');
      stage = 'merchant-form';
      await types.nth(1).press('Enter');
      await first('.cc-merchant-steps').waitFor();
      assert(await first('.account-choice-followup form button[type="submit"]').isDisabled());
    }
    stage = 'assets-and-scripts';
    assert.equal(errors, 0);
    console.log('PASS', name);
  } catch (error) {
    console.error('FAIL', name, stage, error.name);
    if (output) await page.screenshot({
      path: path.join(output, name + '-failure.png'),
      mask: [page.locator('input, textarea, .cc-card, .cc-compare-panel, .cc-compare-bar')],
    }).catch(() => console.error('Screenshot unavailable'));
    process.exitCode = 1;
  } finally {
    await context.close();
  }
}

async function main([url, engine = 'chromium', screen = 'mobile', flag]) {
  const base = previewOrigin(url);
  assert(engines.includes(engine) || engine === 'all');
  assert(Object.hasOwn(screens, screen) || screen === 'all');
  assert(!flag || flag === '--ci');
  const output = process.env.QA_SCREENSHOTS;
  const baseline = process.env.QA_BASELINE;
  if (output) {
    assert(!baseline || path.resolve(output) !== path.resolve(baseline));
    await mkdir(output, { recursive: true });
  }
  const require = createRequire(import.meta.url);
  const playwright = require(require.resolve('playwright', { paths: [
    process.cwd(), path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'),
  ] }));
  for (const selected of engine === 'all' ? engines : [engine]) {
    const browser = await playwright[selected].launch(selected === 'chromium' ? { channel: process.env.QA_BROWSER || 'chrome' } : {});
    try {
      for (const size of screen === 'all' ? Object.keys(screens) : [screen]) {
        for (const language of ['ar', 'en']) {
          await runCase(browser, { engine: selected, screen: size, language, base, ci: !!flag, output, baseline });
        }
      }
    } finally {
      await browser.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error('Browser setup failed', error.name);
    process.exitCode = 1;
  });
}
