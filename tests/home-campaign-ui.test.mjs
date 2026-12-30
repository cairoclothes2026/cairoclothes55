import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup as render } from 'react-dom/server';
import ts from 'typescript';
import * as domain from '../lib/home-campaign.ts';

const { DEFAULT_CAMPAIGN, parseCampaign, activeCampaign } = domain;
const live = { ...DEFAULT_CAMPAIGN, enabled: true, tiles: ['stores', 'women'] };

test('campaign configuration rejects unknown fields, duplicate tiles and invalid dates', () => {
  assert.deepEqual(parseCampaign(live), live);
  for (const field of Object.keys(live)) {
    const source = { ...live };
    delete source[field];
    assert.equal(parseCampaign(source), null);
  }
  for (const change of [
    { version: 2 }, { enabled: 1 }, { html: '<b>Title</b>' }, { palette: 'red' }, { template: 'url' },
    { tiles: [] }, { tiles: ['men', 'men'] }, { tiles: ['women', 'kids', 'men', 'stores'] },
    { tiles: ['https://example.org'] }, { startsAt: '2026-02-29T00:00:00.000Z' }, { endsAt: 42 },
    { startsAt: new Date(30).toISOString(), endsAt: new Date(29).toISOString() },
  ]) assert.equal(parseCampaign({ ...live, ...change }), null);
});

test('campaign is disabled by default and runs only in its half-open interval', () => {
  const config = { ...live, startsAt: new Date(20).toISOString(), endsAt: new Date(40).toISOString() };
  assert.equal(activeCampaign(DEFAULT_CAMPAIGN, 22), null);
  assert.equal(activeCampaign(config, 19), null);
  assert.deepEqual(activeCampaign(config, 20), config);
  assert.deepEqual(activeCampaign(config, 39), config);
  assert.equal(activeCampaign(config, 40), null);
  assert.equal(activeCampaign(config, NaN), null);
  assert.deepEqual(activeCampaign(live, 40), live);
});

// Reuse the dashboard tests' isolated hooks and fetch approach. Never contact the real admin route.
function load(name, modules = {}, fetch = () => assert.fail('Unexpected network request')) {
  const source = readFileSync(new URL('../components/' + name + '.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const result = {};
  const imports = { 'react/jsx-runtime': jsx, '@/lib/home-campaign': domain, ...modules };
  new Function('require', 'exports', 'fetch', outputText)(id => imports[id] ?? { default: {} }, result, fetch);
  return result;
}
const banner = load('HomeCampaign');

test('public tile order and localised links are fixed by the selected destinations', () => {
  for (const locale of ['ar', 'en']) {
    const html = render(banner.CampaignBanner({ locale, campaign: live }));
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
      ['/' + locale + '/stores', '/' + locale + '/women']);
    assert.match(html, locale === 'ar' ? /dir="rtl"/ : /dir="ltr"/);
  }
});

async function editor(reply, cancel = false) {
  let cursor, effect;
  const slots = [], calls = [];
  const react = {
    useState(initial) {
      const n = cursor++;
      if (n >= slots.length) slots[n] = initial;
      return [slots[n], value => { slots[n] = typeof value === 'function' ? value(slots[n]) : value; }];
    },
    useEffect(run) { effect = run; },
  };
  const form = load('HomeCampaignForm', { react, './HomeCampaign': banner }, async (url, opts) => {
    calls.push({ url, ...opts });
    return reply(opts);
  });
  function view(locale = 'en') { cursor = 0; return form.default({ locale }); }
  assert.match(render(view()), /Loading settings/);
  assert.equal(calls.length, 0);
  const unmount = effect();
  if (cancel) unmount();
  await setImmediate();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/admin/home-campaign');
  assert.equal(calls[0].cache, 'no-store');
  assert.equal(calls[0].mode, 'same-origin');
  assert.equal(calls[0].signal.aborted, cancel);
  return { view, calls };
}

test('editor previews both languages without links and POSTs only after explicit submit', async () => {
  const { view, calls } = await editor(() => Response.json({ campaign: live }));
  const html = render(view());
  assert.match(html, /اكتشف أزياء القاهرة/);
  assert.match(html, /Discover Cairo fashion/);
  assert.doesNotMatch(html, /href=/);
  assert.equal(calls.length, 1);
  view().props.onSubmit({ preventDefault() {} });
  await setImmediate();
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].body), live);
  assert.match(render(view()), /Banner enabled/);
});

test('editor offers retry on invalid reads, ignores late replies and never confirms failed saves', async () => {
  const denied = await editor(() => new Response(null, { status: 403 }));
  assert.match(render(denied.view()), /administrator account/);
  const broken = await editor(() => Response.json({ campaign: {} }));
  assert.match(render(broken.view()), /Could not load homepage settings/);
  const late = await editor(() => Response.json({ campaign: live }), true);
  assert.doesNotMatch(render(late.view()), /Save settings/);
  const unconfirmed = await editor(opts => Response.json({ campaign: opts.body ? DEFAULT_CAMPAIGN : live }));
  unconfirmed.view().props.onSubmit({ preventDefault() {} });
  await setImmediate();
  assert.match(render(unconfirmed.view()), /Save not confirmed/);
  assert.doesNotMatch(render(unconfirmed.view()), /Banner enabled/);
});
