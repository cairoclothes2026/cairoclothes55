import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import * as format from '../lib/number-format.ts';
import * as contact from '../lib/whatsapp.ts';
import * as paths from '../lib/home-path.ts';

const hooks = registerHooks({
  resolve(id, context, next) {
    return next(['./number-format', './garment-attributes'].includes(id) ? id + '.ts' : id, context);
  },
});
const facts = await import('../lib/product-facts.ts');
const structured = await import('../lib/structured-catalog.ts');
hooks.deregister();

// Exercise both the product page and its initial markup without a browser or database.
function load(path, modules) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const imports = {
    'react/jsx-runtime': jsx, '@/lib/number-format': format, '@/lib/home-path': paths,
    '@/lib/product-facts': facts, '@/lib/structured-catalog': structured, ...modules,
  };
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    assert.ok(Object.hasOwn(imports, id), 'Unexpected dependency ' + id);
    return imports[id];
  }, exports);
  return exports;
}

const stub = () => null;
const profile = load('components/ProductProfile.tsx', {
  '@/lib/catalog-client': { useCatalog: data => ({ data }) }, '@/lib/whatsapp': contact,
  './WhatsAppLink': { WhatsAppLink: stub }, './StoreDirections': { StoreDirections: stub },
  './ReportListing': { ReportListing: stub }, './CatalogRetry': { CatalogRetry: stub },
  '@/components/PageBrand': { PageBrand: stub },
  '@/components/CatalogImage': { CatalogImage: stub }, '@/components/home/HomeSections': { DemoNotice: stub },
});
const store = { id: 's', slug: 'shop', ar: 'المحل', en: 'Shop', areaId: 'a', addressAr: 'شارع النيل', addressEn: 'Nile Street' };
const area = { id: 'a', ar: 'المعادي', en: 'Maadi' };
const item = { id: 'p', storeId: 's', category: 'men', ar: 'قميص', en: 'Shirt', available: true, price: 500, sizes: ['M', 'L'] };

async function render(locale, product) {
  let graph;
  const { default: Page, generateMetadata } = load('app/[locale]/products/[id]/page.tsx', {
    '@/components/home/home.css': {},
    'next/server': { connection: stub }, 'next/navigation': { notFound: assert.fail },
    '@/components/ProductProfile': profile, '@/components/JsonLd': { JsonLd: ({ data }) => { graph = data['@graph']; return null; } },
    '@/lib/catalog-server': { getPublicCatalog: () => ({ source: 'database', products: [product], stores: [store], areas: [area] }) },
    '@/lib/site-seo': { shouldIndexPage: () => true, absoluteSiteUrl: path => 'https://example.test' + path,
      catalogMetadata: input => input, catalogPlace: locale => area[locale],
      productShareImage: stub, categoryLabels: { men: { ar: 'رجال', en: 'Men' } } },
  });
  const props = { params: Promise.resolve({ id: item.id, locale }) };
  const html = renderToStaticMarkup(await Page(props));
  return { html, schema: graph.find(node => node['@type'] === 'Product'), metadata: await generateMetadata(props) };
}

for (const locale of ['ar', 'en']) {
  const ar = locale === 'ar';
  test('the discounted price matches the visible listing and search snippet in ' + locale, async () => {
    const offer = { ...item, price: 1800, discountPercent: 20 };
    const { metadata, schema, html } = await render(locale, offer);
    assert.equal(schema.offers.price, 1440);
    for (const text of [html, metadata.title, metadata.description]) assert.match(text, /1,440/);
    const unavailable = await render(locale, { ...offer, available:false });
    assert.doesNotMatch(unavailable.metadata.title + unavailable.metadata.description, /1,440|1,800/);
    assert.match(unavailable.metadata.description, ar ? /غير متاح/ : /currently unavailable/);
  });
  test('an existing attribute description appears just once in ' + locale, async () => {
    const summary = ar ? 'قميص · قطن' : 'Shirt · Cotton';
    const { html, schema } = await render(locale, {
      ...item, piece_type: 'Shirt', fabric: 'Cotton', [ar ? 'descriptionAr' : 'descriptionEn']: summary,
    });
    assert.equal(html.split(summary).length, 2);
    assert.equal(schema.material, ar ? 'قطن' : 'Cotton');
  });
  test('visible garment and store answers match Product markup in ' + locale, async () => {
    const { html, schema } = await render(locale, { ...item, piece_type: 'Shirt', colors: ['Navy', 'White', 'Navy', 'Other'], fabric: 'Cotton', pattern: 'Striped' });
    assert.deepEqual(schema.color, ar ? ['كحلي', 'أبيض'] : ['Navy', 'White']);
    assert.equal(schema.material, ar ? 'قطن' : 'Cotton');
    assert.equal(schema.pattern, ar ? 'مخطط' : 'Striped');
    assert.equal(schema.additionalProperty.value, item[locale]);
    assert.ok(html.includes(ar ? 'قميص · كحلي، أبيض · مخطط · قطن' : 'Shirt · Navy, White · Striped · Cotton'));
    const { seller, description } = schema.offers;
    for (const text of [seller.name, seller.address.addressLocality, seller.address.streetAddress, description, ...schema.size]) {
      assert.ok(html.includes(text), text);
    }
  });

  test('unavailable listings omit guessed attributes and buying prompts in ' + locale, async () => {
    const { html, schema } = await render(locale, { ...item, available: false, sizes: [], color: '#ECE8DF', fabric: 'Other', colors: [' ', 'Other', 'constructor'] });
    assert.doesNotMatch(JSON.stringify(schema), /"color"|"material"|"pattern"|"additionalProperty"|"size"|ECE8DF|aggregateRating/);
    assert.doesNotMatch(html, /ما مواصفات القطعة|What are the item details|أين أشتري|Where can I buy/);
    assert.equal(schema.offers.availability, 'https://schema.org/OutOfStock');
    assert.ok(html.includes(schema.offers.description));
    assert.ok(html.includes(ar ? 'لم يحدد المحل المقاسات' : 'The store has not listed sizes'));
  });
}
