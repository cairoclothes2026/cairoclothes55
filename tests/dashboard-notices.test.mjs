import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Export local dashboard helpers only inside this offline test harness.
function component(name, helper) {
  const source = readFileSync(new URL('../components/' + name + '.tsx', import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source + '\nexport { ' + helper + ' };', {
    compilerOptions: {target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS},
  });
  const load = new Function('require', 'exports', 'fetch', outputText);
  return (hooks = {}, fetch = () => assert.fail('Unexpected network request')) => {
    const exports = {};
    const modules = {react: hooks, 'react/jsx-runtime': jsx, '@/lib/supabase': {isSupabaseConfigured: () => true}};
    load(id => modules[id] ?? {}, exports, fetch);
    return exports;
  };
}
const merchant = component('StoreProductManager', 'StoreApplicationStatus');
const admin = component('AdminReview', 'AdminPhotoAlerts, RetryPhotos');
const valid = {productId: '11111111-1111-4111-8111-111111111111', failedAt: '2026-06-02T12:00:00Z'};

test('review notice uses the selected store, active means approved and paused is distinct from rejection', () => {
  const {StoreApplicationStatus} = merchant();
  const state = (status, locale) => renderToStaticMarkup(StoreApplicationStatus({
    store: {status, name_ar: 'المحل', name_en: 'Store <A>'}, locale,
  }));
  for (const [status, ar, en] of [
    ['pending', 'قيد المراجعة', 'under review'], ['active', 'تم اعتماد المحل', 'Store approved'],
    ['rejected', 'تم رفض طلب المحل', 'application rejected'], ['paused', 'موقوف مؤقتًا', 'Store paused'],
  ]) {
    assert(state(status, 'ar').includes(ar));
    const text = state(status, 'en');
    assert(text.includes(en) && text.includes('Store &lt;A&gt;') && text.includes('role="status"'));
  }
  assert.equal(state('unknown', 'en'), '');
});

test('admin photo diagnostics are never mounted on guest, denied or verification screens', () => {
  for (const access of ['checking', 'signed-out', 'denied', 'not-configured', 'verify', 'admin']) {
    const {AdminReview, AdminPhotoAlerts} = admin({
      useEffect() {},
      useState: value => [typeof value === 'function' ? access : value, () => {}],
    });
    function contains(node) {
      if (Array.isArray(node)) return node.some(contains);
      return node?.type === AdminPhotoAlerts || !!node?.props && contains(node.props.children);
    }
    assert.equal(contains(AdminReview({locale:'ar'})), access === 'admin', access);
  }
});

async function photoPanel(response, cancel = false) {
  let state = [], lastApplication, effect, request, incident=null;
  const {AdminPhotoAlerts} = admin({
    useState: initial => initial===null ? [incident,item=>{incident=item;}] : Array.isArray(initial) ? [state, items => { state = items; }] : [lastApplication, time => { lastApplication = time; }],
    useEffect: run => { effect = run; },
  }, async (path, options) => {
    request = {path, ...options};
    return response;
  });
  const render = locale => renderToStaticMarkup(AdminPhotoAlerts({locale}));
  assert.equal(render('en'), '');
  const unmount = effect();
  if (cancel) unmount();
  await setImmediate();
  assert.equal(request.path, '/api/admin/photo-alerts');
  assert.equal(request.mode, 'same-origin');
  assert.equal(request.cache, 'no-store');
  assert.equal(request.method ?? 'GET', 'GET');
  assert.equal(request.signal.aborted, cancel);
  return render;
}

test('empty, unauthorized, malformed or cancelled responses leave no panel', async () => {
  for (const response of [Response.json({alerts: []}), Response.json({alerts: [valid]}, {status: 403}),
    Response.json({alerts: [null, {...valid, failedAt: 'unknown'}, {...valid, productId: 'bad'}]}), new Response('not JSON')]) {
    assert.equal((await photoPanel(response))('ar'), '');
  }
  assert.equal((await photoPanel(Response.json({alerts: [valid]}), true))('en'), '');
});

test('admin panel renders only real photo failures, with isolated IDs and Cairo time', async () => {
  const render = await photoPanel(Response.json({alerts:[valid, {productId:'fake',failedAt:valid.failedAt}]}));
  for (const locale of ['ar', 'en']) {
    const html = render(locale);
    assert(html.includes('<bdi dir="ltr">' + valid.productId + '</bdi>'));
    assert(html.includes(valid.failedAt) && !html.includes('fake'));
    assert(html.includes(locale === 'ar' ? 'بتوقيت القاهرة' : '15:00'));
  }
});

test('a recent application has a separate admin notice without a false photo failure', async () => {
  const render = await photoPanel(Response.json({ alerts:[], lastApplication:Date.now() }));
  assert.match(render('ar'), /آخر طلب انضمام/);
  assert.match(render('en'), /Latest store application/);
  assert.doesNotMatch(render('en'), /photo processing/);
  const expired = await photoPanel(Response.json({ alerts:[], lastApplication:1 }));
  assert.equal(expired('ar'), '');
});

test('only pending entries offer a bilingual, explicit admin retry', async () => {
  const terminal = await photoPanel(Response.json({alerts:[valid]}));
  assert.doesNotMatch(terminal('en'), /Retry pending jobs/);
  const pending = await photoPanel(Response.json({alerts:[{...valid,pending:true}]}));
  assert.match(pending('en'), /Retry pending jobs/);
  assert.match(pending('ar'), /إعادة إرسال المهام المعلّقة/);

  const calls = [];
  let busy = false, notice = null;
  const {RetryPhotos} = admin({
    useState: initial => initial === false ? [busy, next=>{busy=next;}] : [notice, next=>{notice=next;}],
  }, async (path, options) => {
    calls.push({path,...options});
    return Response.json({queued:2,incomplete:false});
  });
  const render=()=>RetryPhotos({locale:'en'});
  const button=render().props.children[0];
  assert.equal(calls.length,0);
  await button.props.onClick();
  assert.deepEqual(calls,[{path:'/api/admin/photo-alerts',method:'POST',mode:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'}}]);
  assert.equal(render().props.children[0].props.disabled,true);
  assert.match(renderToStaticMarkup(render()), /Jobs sent to the queue: 2/);
});

test('service notices are bilingual, time limited and use fixed descriptions', async () => {
  const panel = await photoPanel(Response.json({alerts:[],incident:{kind:'page',at:Date.now()}}));
  assert.match(panel('ar'),/عرض الصفحات/);
  assert.match(panel('en'),/loading pages/);
  for (const incident of [{kind:'foreign',at:Date.now()},{kind:'page',at:1}]) {
    const render = await photoPanel(Response.json({alerts:[],incident}));
    assert.equal(render('en'),'');
  }
});
