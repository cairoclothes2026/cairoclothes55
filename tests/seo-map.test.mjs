import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const origin = 'https://cairoclothes.com';
process.env.NODE_ENV = 'production';
process.env.NEXT_PUBLIC_SITE_URL = origin;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://catalog.invalid';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-key';

// Exercise the actual HTTP handlers. Stub only the anonymous REST endpoint.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    return next(id, context);
  },
});
const { GET: index } = await import('../app/sitemap.xml/route.ts');
const { GET: getPart } = await import('../app/sitemap/[part]/route.ts');
const { default: robots } = await import('../app/robots.ts');
const { catalogCollection, catalogMetadata, localizedAlternates, shouldIndexPage } = await import('../lib/site-seo.ts');
hooks.deregister();

const part = name => getPart(new Request(origin + '/sitemap/' + name), { params: Promise.resolve({ part:name }) });
const summary = { pageSize:1000, products:1001, stores:1, locations:1, latest:'2025-04-15',
  categories:{ men:'2025-04-15', women:null } };
function stub(t, callback) {
  t.mock.method(globalThis,'fetch',async (url, init) => {
    assert.equal(url.origin, 'https://catalog.invalid');
    assert.equal(url.pathname, '/rest/v1/rpc/catalog_sitemap');
    assert.deepEqual(init.headers, { apikey:'test-key', Accept:'application/json' });
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    return Response.json(callback(url.searchParams.get('p_kind'),Number(url.searchParams.get('p_page'))));
  });
}
test('sitemap requests reject redirects without forwarding public credentials', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([url.origin, init.redirect]);
    return Response.redirect('https://other.invalid/', 302);
  });
  assert.equal((await index()).status, 503);
  assert.deepEqual(requests, [['https://catalog.invalid', 'manual']]);
});

const locations = xml => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1].slice(origin.length));

test('sitemap index splits anonymous projected rows and keeps public paths', async t => {
  stub(t, (kind, page) => {
    if (kind === 'index') return summary;
    if (kind === 'locations') return [{ id:'new district', changed:'2025-04-15' }];
    if (kind === 'stores') return [{ id:'a&b', changed:'invalid' }];
    if (page === 1) return Array.from({ length:1000 }, (_,i) => ({ id:'p'+i }));
    return page === 2 ? [{id:'p1000'}] : [];
  });
  const response = await index();
  assert.equal(response.status,200);
  assert.match(response.headers.get('Content-Type'),/^application\/xml/);
  const xml = await response.text();
  assert.match(xml, /<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.doesNotMatch(xml, /lastmod|\/en\//);
  assert.deepEqual(locations(xml),['/sitemap/pages.xml','/sitemap/products-1.xml','/sitemap/products-2.xml',
    '/sitemap/stores-1.xml','/sitemap/locations-1.xml']);
  const pages = await (await part('pages.xml')).text();
  assert.deepEqual(locations(pages).sort(), ['/','/ar/about','/ar/men','/ar/stores','/ar/women',
    '/en','/en/about','/en/men','/en/stores','/en/women']);
  assert.match(pages, /xmlns:xhtml="http:\/\/www.w3.org\/1999\/xhtml"/);
  assert.doesNotMatch(pages, /login|admin|online-stores|account|subscriptions|register/);
  assert.match(pages,/\/ar\/men<\/loc><lastmod>2025-04-15T00:00:00.000Z/);
  assert.match(pages,/\/ar\/about<\/loc><xhtml:link/);
  for (const [block] of pages.matchAll(/<url>.*?<\/url>/g)) {
    const [url] = locations(block);
    const suffix = url === '/' || url === '/en' ? '' : url.slice(3);
    const ar = suffix ? '/ar' + suffix : '/';
    const links = [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g)];
    assert.deepEqual(links.map(([, lang, href]) => [lang,href]), [
      ['ar',origin+ar],['en',origin+'/en'+suffix],['x-default',origin+ar],
    ]);
  }
  const urls = locations(await (await part('products-1.xml')).text());
  assert.equal(urls.length,2000);
  assert.deepEqual(urls.slice(-2),['/ar/products/p999','/en/products/p999']);
  assert.deepEqual(locations(await (await part('products-2.xml')).text()),['/ar/products/p1000','/en/products/p1000']);
  assert.deepEqual(locations(await (await part('locations-1.xml')).text()),['/ar/locations/new%20district','/en/locations/new%20district']);
  const stores = await (await part('stores-1.xml')).text();
  assert.deepEqual(locations(stores),['/ar/stores/a%26b','/en/stores/a%26b']);
  assert.doesNotMatch(stores,/lastmod/);
  for (const bad of ['products-0.xml','products-3.xml','products-50001.xml','admin-1.xml','pages']) {
    assert.equal((await part(bad)).status,404);
  }
  assert.equal(robots().sitemap, origin + '/sitemap.xml');
  assert.deepEqual(robots().rules.disallow, ['/api/', '/auth/']);
});

test('product lastmod follows stored price and availability updates and ignores invalid or future dates', async t => {
  const row = { id:'polo',changed:'2025-12-24T10:00:00Z' };
  stub(t, () => [row]);
  for (const stamp of ['2025-12-24T10:00:00Z','2025-12-24T11:00:00Z','2025-12-24T12:00:00Z']) {
    row.changed = stamp;
    const response = await part('products-1.xml');
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    const body = await response.text();
    for (const locale of ['ar','en']) {
      assert.ok(body.includes('/'+locale+'/products/polo</loc><lastmod>'+new Date(stamp).toISOString()+'</lastmod>'));
    }
  }
  for (const invalid of [null,'not-a-date','2999-01-01']) {
    row.changed = invalid;
    assert.doesNotMatch(await (await part('products-1.xml')).text(),/lastmod/);
  }
});

test('outage, bad payloads and oversized index return retryable errors instead of dropping pages', async t => {
  let data = { ...summary, products:50_000_000 };
  stub(t, () => data);
  assert.equal((await index()).status,503);
  data = { source:'demo' };
  assert.equal((await index()).status,503);
  data = Array(1001).fill({id:'bad'});
  assert.equal((await part('products-1.xml')).status,503);
  t.mock.method(globalThis,'fetch',async () => new Response(null,{status:502}));
  const response = await index();
  assert.equal(response.status,503);
  assert.equal(response.headers.get('Retry-After'),'120');
});

test('missing database config never emits demo entries', async () => {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try {
    assert.deepEqual(locations(await (await index()).text()),['/sitemap/pages.xml']);
    assert.deepEqual(locations(await (await part('pages.xml')).text()),['/','/en','/ar/about','/en/about']);
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = key;
  }
  for (const data of [null, { source:'demo' }]) assert.equal(shouldIndexPage(data,true),false);
  assert.equal(shouldIndexPage({ source:'database' }, false),false);
  assert.equal(shouldIndexPage({ source:'database' }, true),true);
});

test('published Arabic and English URLs self-canonicalize and point to each other', () => {
  const home = { ar: '/', en: '/en', 'x-default': '/' };
  for (const locale of ['ar','en']) {
    assert.deepEqual(localizedAlternates(locale, home[locale], true), { canonical: home[locale], languages: home });
    const privatePath = '/'+locale+'/delete-account';
    assert.deepEqual(localizedAlternates(locale, privatePath), { canonical: privatePath });
  }
  assert.equal(localizedAlternates('en','/ar/stores',true), undefined);
  for (const path of ['/stores', '/products/p1', '/stores/shop-1', '/men?page=2', '/locations/nasr%20city']) {
    const input = { path, title: 'Item', description: 'Details', index: true };
    const languages = { ar:'/ar'+path, en:'/en'+path, 'x-default':'/ar'+path };
    for (const locale of ['ar','en']) {
      const page = catalogMetadata({ ...input, locale });
      const canonical = languages[locale];
      assert.deepEqual(page.alternates, { canonical, languages });
      assert.equal(page.openGraph.url, origin+canonical);
      assert.deepEqual(page.robots, { index: true, follow: true });
      const filtered = catalogMetadata({ ...input, locale, index: false });
      assert.deepEqual(filtered.robots, { index: false, follow: true });
      assert.deepEqual(filtered.alternates, { canonical });
    }
  }
});

test('collection markup matches the linked listings, language and canonical page only', () => {
  const stores = [{ ar:'محل', en:'Store', slug:'a&b', phone:'omit-this' }];
  const products = [{ ar:'قميص', en:'Shirt', id:'item 1' }];
  for (const locale of ['ar','en']) {
    const prefix = origin + '/' + locale;
    const store = { name:stores[0][locale], url:prefix+'/stores/a%26b' };
    const product = { name:products[0][locale], url:prefix+'/products/item%201' };
    for (const [path, visible, expected] of [
      ['/locations/test', { stores, products }, [store, product]],
      ['/stores?page=2', { stores }, [store]],
      ['/men', { products }, [product]],
    ]) {
      const page = { locale, path, title:'Page name', description:'Details', index:true };
      const schema = catalogCollection(page, 'Page', visible);
      const [nav, collection] = schema['@graph'];
      assert.equal(nav.itemListElement[0].item, locale === 'ar' ? origin+'/' : origin+'/en');
      assert.equal(nav.itemListElement[1].item, collection.url);
      assert.equal(collection.url, catalogMetadata(page).openGraph.url);
      assert.equal(collection.inLanguage, locale+'-EG');
      assert.deepEqual(collection.mainEntity.itemListElement, expected.map((row,i) => ({
        '@type':'ListItem', position:i+1, ...row,
      })));
      assert.equal(catalogCollection({ ...page, index:false }, 'Page', visible), null);
      assert.equal(catalogCollection(page, 'Page', {}), null);
    }
  }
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
