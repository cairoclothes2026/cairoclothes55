import { absoluteSiteUrl, canIndexHome, canIndexSite, categoryLabels, languageRoutes } from '@/lib/site-seo';

const kinds = ['products', 'stores', 'locations'] as const;
type Kind = (typeof kinds)[number];
type Summary = {
  pageSize: number;
  products: number;
  stores: number;
  locations: number;
  categories: Record<string, unknown>;
  latest?: string;
};
const limit = 50_000;
const pageSize = 1000;
const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>\n';
const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';

function documentXml(root: 'sitemapindex' | 'urlset', entries: string[]) {
  if (entries.length > limit) throw Error('Sitemap too large');
  const languages = root === 'urlset' ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
  return xmlHeader + '<' + root + ' xmlns="' + namespace + '"' + languages + '>\n' +
    entries.join('\n') + '\n</' + root + '>\n';
}

function xmlUrl(path: string) {
  const url = absoluteSiteUrl(path);
  if (!url || url.length >= 2048) throw Error('Invalid sitemap URL');
  return url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function entries(path: string, changed?: unknown) {
  const ms = typeof changed === 'string' ? Date.parse(changed) : NaN;
  const lastmod = Number.isFinite(ms) && ms <= Date.now()
    ? '<lastmod>' + new Date(ms).toISOString() + '</lastmod>' : '';
  const paths = languageRoutes(path);
  const links = Object.entries(paths).map(([language, href]) =>
    `<xhtml:link rel="alternate" hreflang="${language}" href="${xmlUrl(href)}"/>`).join('');
  return [paths.ar, paths.en].map(href => `<url><loc>${xmlUrl(href)}</loc>${lastmod}${links}</url>`);
}

// Always use public anonymous credentials. Never forward a crawler's cookies or auth.
const pending = new Map<string, Promise<unknown>>();
function projection(kind: Kind | 'index', page: number) {
  const key = kind + ':' + page;
  const current = pending.get(key);
  if (current) return current;
  const job = fetchProjection(kind, page).finally(() => pending.delete(key));
  if (pending.size < 32) pending.set(key, job);
  return job;
}

async function fetchProjection(kind: Kind | 'index', page: number): Promise<unknown> {
  const url = new URL('/rest/v1/rpc/catalog_sitemap', process.env.NEXT_PUBLIC_SUPABASE_URL!);
  url.searchParams.set('p_kind', kind);
  url.searchParams.set('p_page', String(page));
  const response = await fetch(url, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, Accept: 'application/json' },
    credentials: 'omit', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw Error('Sitemap unavailable');
  return response.json();
}

async function summary(): Promise<Summary> {
  if (!canIndexSite()) return { products: 0, stores: 0, locations: 0, categories: {}, pageSize };
  const data = await projection('index', 1) as Summary;
  if (!data || data.pageSize !== pageSize || !data.categories || typeof data.categories !== 'object'
    || Array.isArray(data.categories) || kinds.some(kind => !Number.isSafeInteger(data[kind]) || data[kind] < 0)) {
    throw Error('Invalid sitemap summary');
  }
  return data;
}

function indexXml(data: Summary) {
  const parts = ['pages.xml'];
  for (const kind of kinds) {
    const count = Math.ceil(data[kind] / data.pageSize);
    if (parts.length + count > limit) throw Error('Sitemap index too large');
    for (let page = 1; page <= count; page++) parts.push(kind + '-' + page + '.xml');
  }
  // No synthetic modification times for the XML files themselves.
  return documentXml('sitemapindex', parts.map(part => '<sitemap><loc>' + xmlUrl('/sitemap/' + part) + '</loc></sitemap>'));
}

function pagesXml(data: Summary) {
  const urls = [...entries('', data.latest), ...entries('/about')];
  if (data.stores > 0) urls.push(...entries('/stores', data.latest));
  for (const category of Object.keys(categoryLabels)) {
    if (Object.hasOwn(data.categories, category)) {
      urls.push(...entries('/' + category, data.categories[category]));
    }
  }
  return documentXml('urlset', urls);
}

async function partXml(part: string) {
  if (part === 'pages.xml') return pagesXml(await summary());
  const match = /^(products|stores|locations)-([1-9]\d{0,4})\.xml$/.exec(part);
  if (!match || Number(match[2]) > limit || !canIndexSite()) return null;
  const kind = match[1] as Kind;
  const rows = await projection(kind, Number(match[2]));
  if (!Array.isArray(rows) || rows.length > pageSize) throw Error('Invalid sitemap part');
  if (!rows.length) return null;
  return documentXml('urlset', rows.flatMap(row => {
    if (!row || typeof row.id !== 'string' || !row.id || row.id === '.' || row.id === '..') {
      throw Error('Invalid sitemap row');
    }
    return entries('/' + kind + '/' + encodeURIComponent(row.id), row.changed);
  }));
}

export async function sitemapResponse(part?: string) {
  const start = Date.now();
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  try {
    const xml = !canIndexHome()
      ? (part === undefined ? documentXml('sitemapindex', []) : null)
      : part === undefined ? indexXml(await summary()) : await partXml(part);
    if (!xml) return new Response(null, { status: 404, headers });
    return new Response(xml, { headers: { ...headers, 'Server-Timing': 'sitemap;dur=' + (Date.now() - start), 'Content-Type': 'application/xml; charset=utf-8' } });
  } catch {
    // A transient outage must not tell crawlers that published URLs disappeared.
    return new Response(null, { status: 503, headers: { ...headers, 'Retry-After': '120' } });
  }
}
