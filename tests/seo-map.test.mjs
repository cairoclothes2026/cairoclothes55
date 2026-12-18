import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const origin = 'https://cairoclothes.com';
process.env.NODE_ENV = 'production';
process.env.NEXT_PUBLIC_SITE_URL = origin;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://catalog.invalid';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-key';

// Replace only the request context and database read. Use the actual metadata routes.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next('data:text/javascript,export function connection() {}', context);
    if (id === '@/lib/catalog-server') {
      return next('data:text/javascript,export let getPublicCatalog;export function setCatalogFixture(data){getPublicCatalog=()=>data}', context);
    }
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    return next(id, context);
  },
});
const { setCatalogFixture } = await import('@/lib/catalog-server');
const { default: sitemap } = await import('../app/sitemap.ts');
const { default: robots } = await import('../app/robots.ts');
const { catalogMetadata, localizedAlternates, shouldIndexPage } = await import('../lib/site-seo.ts');
hooks.deregister();

test('sitemap follows active database areas, excludes empty areas and unpublished records', async () => {
  setCatalogFixture({
    source: 'database',
    areas: [{ id: 'new district' }, { id: 'empty' }],
    stores: [
      { id: 'one', slug: 'shop-1', areaId: 'new district' },
      { id: 'two', slug: 'shop-2', areaId: 'new district' },
      { id: 'three', slug: 'shop-3', areaId: 'nasr-city' }, // area not active
    ],
    products: [
      { id: 'p1', storeId: 'one', areaId: 'new district', category: 'men', updatedAt: '2026-01-02' },
      { id: 'p2', storeId: 'two', areaId: 'new district', category: 'men', updatedAt: 'invalid' },
      { id: 'missing', storeId: 'unpublished', areaId: 'empty', category: 'women' },
    ],
  });
  const entries = await sitemap();
  const expected = ['/', '/ar/about', '/ar/stores', '/ar/stores/shop-1', '/ar/stores/shop-2', '/ar/stores/shop-3',
    '/ar/products/p1', '/ar/products/p2', '/ar/men', '/ar/locations/new%20district'];
  assert.deepEqual(entries.map(item => item.url).sort(), expected.map(path => origin + path).sort());
  assert.deepEqual(entries.filter(item => item.lastModified).map(item => item.lastModified), [new Date('2026-01-02')]);
  assert.equal(robots().sitemap, origin + '/sitemap.xml');
  assert.deepEqual(robots().rules.disallow, ['/api/', '/auth/']);
});

test('only direct Arabic landings advertise canonical and language URLs', () => {
  assert.deepEqual(localizedAlternates('ar', '/'), { canonical: '/', languages: { ar: '/', 'x-default': '/' } });
  assert.equal(localizedAlternates('en', '/en'), undefined);
  for (const path of ['/stores', '/products/p1', '/stores/shop-1', '/men?page=2', '/locations/nasr-city']) {
    const input = { path, title: 'Item', description: 'Details', index: true };
    const ar = catalogMetadata({ ...input, locale: 'ar' });
    const canonical = '/ar' + path;
    assert.deepEqual(ar.alternates, { canonical, languages: { ar: canonical, 'x-default': canonical } });
    assert.deepEqual(ar.robots, { index: true, follow: true });
    const en = catalogMetadata({ ...input, locale: 'en' });
    assert.equal(en.alternates, undefined);
    assert.deepEqual(en.robots, { index: false, follow: true });
    assert.equal(catalogMetadata({ ...input, locale: 'ar', index: false }).robots.index, false);
  }
});

test('demo records, missing catalog data and empty pages stay out of search', async () => {
  for (const data of [null, { source: 'demo' }]) {
    setCatalogFixture(data);
    assert.deepEqual((await sitemap()).map(item => item.url), [origin + '/', origin + '/ar/about']);
    assert.equal(shouldIndexPage(data, true), false);
  }
  assert.equal(shouldIndexPage({ source: 'database' }, false), false);
  assert.equal(shouldIndexPage({ source: 'database' }, true), true);
});

test('crawler metadata resolves up front without disabling browser streaming', async () => {
  const { default: config } = await import('../next.config.ts');
  // Both build tools serialize the pattern source, then use case-insensitive matching.
  const bots = new RegExp(config.htmlLimitedBots.source, 'i');
  for (const agent of ['Googlebot/2.1', 'Googlebot-Image/1.0', 'Google-InspectionTool/1.0',
    'AdsBot-Google', 'bingbot/2.0', 'Twitterbot', 'facebookexternalhit', 'WhatsApp', 'meta-externalagent']) {
    assert.match(agent, bots);
  }
  assert.doesNotMatch('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', bots);
});
