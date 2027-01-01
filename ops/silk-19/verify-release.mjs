// Exercise the actual queue probe code against public GETs. Never enqueue a
// message, access an account or use deployment credentials in this step.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import consumer from './consumer.js';

const site = 'https://cairoclothes.com';
const required = ['home','catalog','home-repeat','style','menu','interface','nav','price','strip','hero','film','still','logo'];
const player = '/cc-hero-25.mjs';
const frame = '/images/cc-walk-frame-25.webp';
const film = '/cc-walk-25.webm';
const asset = path => readFileSync(new URL('../../public' + path, import.meta.url));

export function documentMatches(path, text) {
  if (path === '/sitemap.xml') return text.includes('<sitemapindex') &&
    text.includes('<loc>' + site + '/sitemap/pages.xml</loc>') && text.includes('</sitemapindex>');
  if (!/<html\b/i.test(text) || /Internal Server Error|Application error:|تعذّر تحميل المنتجات|unable to load products/i.test(text)) return false;
  const lang = path.startsWith('/en') ? 'en' : 'ar';
  if (!text.includes('lang="' + lang + '"') || !text.includes('/cc19/static/')) return false;
  if (path === '/' || path === '/en') return text.includes(player) && text.includes(frame) &&
    text.includes('id="discover"') && !/\/cc-hero-(?:22|23|24)\.mjs|\/images\/cairo-shopping-family\.webp/.test(text);
  if (path.endsWith('/stores')) return text.includes('cc-directory-filter');
  return text.includes('href="' + site + path + '"');
}

export async function verifyRelease(get = fetch, queue = consumer.queue) {
  const checks = new Map();
  const storefront = async request => {
    if (new URL(request.url).origin !== site || request.method !== 'GET' ||
        request.redirect !== 'manual' || request.headers.has('cookie') || request.headers.has('authorization'))
      throw Error('Only anonymous storefront checks are allowed');
    return get(request);
  };
  let ack = 0;
  await queue({messages:[{body:{kind:'check-release'},ack(){ ack++; }}]},{
    STOREFRONT:{fetch:storefront},
    CC_PERF:{writeDataPoint({blobs:[name,state],doubles:[,status,size]}) {
      checks.set(name, state === 'ok' && status === 200 && size > 0);
    }},
  });
  checks.set('ack',ack === 1);
  for (const name of required) if (!checks.has('probe-' + name)) checks.set('probe-' + name,false);
  if (checks.has('probe-grid-one') !== checks.has('probe-grid-two')) checks.set('grid-pair',false);

  async function check(path, validate, headers) {
    try {
      const response = await storefront(new Request(site + path, {
        redirect:'manual', signal:AbortSignal.timeout(15000), headers,
      }));
      checks.set(path, !!(await validate(response)));
    } catch { checks.set(path, false); }
  }
  for (const path of ['/','/en','/ar/men','/ar/women','/ar/kids','/ar/stores','/en/stores','/sitemap.xml']) {
    await check(path, async r => r.status === 200 && documentMatches(path, await r.text()));
  }
  const normalize = text => text.replaceAll('\r\n','\n');
  for (const version of [25,24,23,22]) {
    await check(player.replace('25',version), async r => r.status === 200 &&
      normalize(await r.text()) === normalize(asset(player).toString()));
    await check(frame.replace('25',version), async r => r.status === 200 &&
      r.headers.get('content-type')?.startsWith('image/webp') &&
      Buffer.from(await r.arrayBuffer()).equals(asset(frame)));
  }
  await check(film, async r => {
    if (r.status !== 206 || r.headers.get('content-range') !== 'bytes 0-1/' + asset(film).length) {
      await r.body?.cancel();
      return false;
    }
    return Buffer.from(await r.arrayBuffer()).equals(asset(film).subarray(0,2));
  }, {Range:'bytes=0-1'});
  return checks;
}

export async function confirmRelease(verify = verifyRelease, wait = delay) {
  for (const [attempt, ms] of [0, 10000, 30000].entries()) {
    if (ms) await wait(ms);
    const checks = await verify();
    const failed = [...checks].filter(([,ok]) => !ok).map(([name]) => name);
    console.log('Round', attempt + 1, 'passed', checks.size - failed.length, 'of', checks.size);
    if (!failed.length) return;
    console.warn('Unconfirmed checks', failed.join(', '));
  }
  throw Error('Release checks did not pass. Verify the active version before considering rollback.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await confirmRelease();
