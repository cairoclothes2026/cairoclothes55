import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const stub = 'data:text/javascript,' + encodeURIComponent([
  'export const api = {};',
  'export const createSupabaseBrowserClient = () => api.settings;',
  'export const isSupabaseConfigured = () => true;',
  'export const publicReader = () => api.catalog;',
].join('\n'));
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === './supabase' || id === './catalog-client') return next(stub, context);
    if (id.startsWith('./') && context.parentURL?.includes('/lib/')) id += '.ts';
    return next(id, context);
  },
});
const { api } = await import(stub);
const { useSearchSettings, refreshDelay } = await import('../lib/search-settings.ts');
const { nearbyAreas, publicPins } = await import('../lib/public-pins.ts');
hooks.deregister();

test('settings jitter spans 100–140 seconds with a capped exponential retry interval', () => {
  assert.deepEqual([0, .5, 1].map(jitter => refreshDelay(0, jitter)), [100000, 120000, 140000]);
  assert.deepEqual([1, 2, 3, 4, 40].map(n => refreshDelay(n, .5)), [240000, 480000, 960000, 960000, 960000]);
});

// Run the production hook in two independently subscribed React components.
// Advance the poll clock manually, without waiting minutes or replacing React's scheduler.
async function mountSettings(t) {
  const doc = Object.assign(new EventTarget(), { nodeType: 9, documentElement: {}, hidden: false });
  const win = Object.assign(new EventTarget(), { document: doc, HTMLIFrameElement: class {} });
  globalThis.document = doc;
  globalThis.window = doc.defaultView = win;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 1, tagName: 'DIV', ownerDocument: doc }));
  const timers = new Map();
  let now = Date.now();
  const originalSet = globalThis.setTimeout, originalClear = globalThis.clearTimeout;
  t.mock.method(Date, 'now', () => now);
  win.setTimeout = t.mock.method(globalThis, 'setTimeout', (callback, ms, ...args) => {
    if (ms < 100000) return originalSet(callback, ms, ...args);
    const key = {};
    timers.set(key, { callback, ms });
    return key;
  });
  win.clearTimeout = t.mock.method(globalThis, 'clearTimeout', key => {
    if (!timers.delete(key)) originalClear(key);
  });
  const state = {
    reads: 0, timers, views: {}, fail: false, pending: null,
    render: async n => act(async () => root.render(Array.from({length:n}, (_,i)=>createElement(Probe, {key:i, index:i})))),
    async tick() {
      assert.equal(timers.size, 1, 'one poll timer per tab');
      const [key, {callback, ms}] = timers.entries().next().value;
      timers.delete(key);
      now += ms;
      await act(async () => { callback(); });
      return ms;
    },
    async focus(hidden) {
      doc.hidden = hidden;
      await act(async () => {
        doc.dispatchEvent(new Event('visibilitychange'));
        win.dispatchEvent(new Event('focus'));
      });
    },
  };
  function Probe({ index }) {
    state.views[index] = useSearchSettings();
    return null;
  }
  api.settings = {
    from(table) { assert.equal(table, 'catalog_search_settings'); return this; },
    select() { return this; }, eq() { return this; }, abortSignal() { return this; },
    async single() {
      state.reads++;
      if (state.pending) return state.pending.promise;
      if (state.fail) return {error: 'offline'};
      return {data:{weekly_limit: true, hide_guest_search: state.reads % 2 === 0}};
    },
  };
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    delete api.settings;
    assert.equal(timers.size, 0);
  });
  await state.render(2);
  return state;
}

test('two settings consumers share one timer, pause while hidden and dispose after the final unmount', async t => {
  const s = await mountSettings(t);
  assert.equal(s.reads, 1);
  assert.equal(s.views[0].settings.hide_guest_search, false);
  assert.deepEqual(s.views[0], s.views[1]);
  const delay = await s.tick();
  assert.ok(delay >= 100000 && delay <= 140000);
  assert.equal(s.reads, 2);
  assert.equal(s.views[0].settings.hide_guest_search, true);
  assert.deepEqual(s.views[0], s.views[1]);
  await s.focus(true);
  if (s.timers.size) await s.tick();
  assert.equal(s.reads, 2);
  assert.equal(s.timers.size, 0);
  await s.focus(false);
  assert.equal(s.reads, 3);
  await s.render(1);
  await s.tick();
  assert.equal(s.reads, 4);
  await s.render(0);
  assert.equal(s.timers.size, 0);
  await s.focus(false);
  assert.equal(s.reads, 4);
});

test('settings retries back off, preserve the last result and recover for both subscribers', async t => {
  const s = await mountSettings(t);
  s.fail = true;
  await s.tick();
  assert.equal(s.views[1].failed, true);
  assert.equal(s.views[0].settings.hide_guest_search, false);
  await s.focus(false);
  assert.equal(s.reads, 2);
  s.fail = false;
  const delay = await s.tick();
  assert.ok(delay >= 200000 && delay <= 280000);
  assert.equal(s.reads, 3);
  assert.equal(s.views[0].failed, false);
  assert.deepEqual(s.views[0], s.views[1]);
  assert.ok((await s.tick()) <= 140000);
});

test('an older read cannot overwrite a freshly saved setting', async t => {
  const s = await mountSettings(t);
  s.pending = Promise.withResolvers();
  await s.tick();
  const saved = {weekly_limit:false, hide_guest_search:true};
  await act(async () => window.dispatchEvent(new CustomEvent('search-settings-changed', {detail:saved})));
  await act(async () => { s.pending.resolve({data:{weekly_limit:true, hide_guest_search:false}}); });
  assert.deepEqual(s.views[0], {settings:saved, failed:false});
  assert.deepEqual(s.views[0], s.views[1]);
  assert.equal(s.timers.size, 1);
});

const point = {latitude:30.123456, longitude:31.234567};
const area = (area_id, west) => ({area_id, west, east:west + .01, south:30.12, north:30.13, needs_link:false});
const bounds = [area('near',31.23),area('adjacent',31.241),area('far',32.2),{...area('linked',33.4),needs_link:true}];

function pinIndex(t, areas, rows, signal) {
  const calls=[];
  api.catalog = {
    rpc(...args) {
      calls.push(['rpc', ...args]);
      return {abortSignal: async s => {assert.equal(s,signal);return {data:areas};}};
    },
    from(table) {
      calls.push(['from',table]);
      let subset, cursor='';
      return {
        select(...args) {calls.push(['select',...args]);return this;},
        in(column,ids) {calls.push(['in',column,ids]);subset=ids;return this;},
        eq(...args) {calls.push(['eq',...args]);return this;},
        order(...args) {calls.push(['order',...args]);return this;},
        limit(n) {assert.equal(n,500);return this;},
        gt(column,last) {calls.push(['gt',column,last]);cursor=last;return this;},
        async abortSignal(s) {
          assert.equal(s,signal);
          const matches=rows.filter(row=>subset.includes(row.area_id)&&row.id>cursor);
          return {data:matches.slice(0,500), count:cursor?null:matches.length};
        },
      };
    },
  };
  t.after(()=>{delete api.catalog;});
  return calls;
}

test('nearby shop queries preserve cross-area and map-link matches without disclosing coordinates', async t => {
  const signal=new AbortController().signal;
  const rows=[
    {id:'a', area_id:'near', latitude:30.12, longitude:31.23},
    {id:'b', area_id:'adjacent', latitude:30.125, longitude:31.241},
    {id:'c', area_id:'linked', location_url:'https://maps.google.com/?q=30.124,31.235'},
    {id:'d', area_id:'linked', location_url:'https://example.invalid/?q=30.124,31.235'},
    {id:'00000000-0000-0000-0000-000000000101', area_id:'near', latitude:30.12, longitude:31.23},
  ];
  const calls=pinIndex(t,bounds,rows,signal);
  assert.deepEqual(nearbyAreas(bounds,point,1),['near','adjacent','linked']);
  const pins=await publicPins(signal,point,1);
  assert.deepEqual(pins.map(p=>p.id),['a','b','c']);
  assert.deepEqual(pins[2],{id:'c',areaId:'linked',latitude:30.124,longitude:31.235});
  assert.deepEqual(calls[0],['rpc','cc_pin_bounds']);
  assert.deepEqual(calls.find(c=>c[0]==='in'),['in','area_id',['near','adjacent','linked']]);
  assert.deepEqual(calls.find(c=>c[0]==='eq'),['eq','status','active']);
  assert.equal(calls.find(c=>c[0]==='select')[1], 'id,area_id,latitude,longitude,location_url');
  for(const value of Object.values(point))assert.equal(JSON.stringify(calls).includes(String(value)),false);
});

test('nearby index batches 33 districts, continues past 500 records and respects cancellation', async t => {
  const controller=new AbortController();
  const areas=Array.from({length:33},(_,i)=>area('district'+i,31.23));
  const rows=Array.from({length:502},(_,i)=>({id:String(i).padStart(3,'0'),area_id:i===501?'district32':'district0',latitude:30.12,longitude:31.23}));
  const calls=pinIndex(t,areas,rows,controller.signal);
  const pins=await publicPins(controller.signal,point,1);
  assert.equal(new Set(pins.map(p=>p.id)).size,502);
  assert.deepEqual(calls.filter(c=>c[0]==='in').map(c=>c[2].length), [32,32,1]);
  assert.deepEqual(calls.filter(c=>c[0]==='gt'),[['gt','id','499']]);
  controller.abort();
  await assert.rejects(publicPins(controller.signal,point,1),{name:'AbortError'});
  assert.equal(calls.filter(c=>c[0]==='from').length,3);
});
