import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { parseReturnState } from '../lib/discovery-state.ts';

const fixture = 'data:text/javascript,' + encodeURIComponent(`
  export const api = {};
  export const createSupabaseBrowserClient = () => api;
  export const readSearchSettings = async () => ({ hide_guest_search: api.hidden });
  export const publicReader = () => api;
  export const readDiscoveryPage = async (db, filters, after, signal) => {
    db.reads.push({ filters, after });
    if (db.onRead) return db.onRead(filters, signal);
    return { products: [{ id: db.reads.length }], stores: [] };
  };
`);
const hooks = registerHooks({
  resolve(id, context, next) {
    if (['./supabase', './search-settings', './catalog-reader', './catalog-client'].includes(id)) return next(fixture, context);
    if (id.startsWith('./') && context.parentURL?.includes('/lib/')) id += '.ts';
    return next(id, context);
  },
});
const { api } = await import(fixture);
const { useWeeklySearch } = await import('../lib/use-weekly-search.ts');
const { useDiscoveryPage, prepareSearch } = await import('../lib/use-discovery-page.ts');
hooks.deregister();

// Mount real React hooks without rendering any DOM nodes.
async function mount(t, owner) {
  const doc = Object.assign(new EventTarget(), { nodeType: 9, documentElement: {} });
  globalThis.window = doc.defaultView = { document: doc, HTMLIFrameElement: class {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 1, tagName: 'DIV', ownerDocument: doc }));
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  const initial = { source: 'database', products: [], stores: [] };
  const current = {
    render: account => act(async () => root.render(createElement(Probe, { account }))),
    filter: size => act(async () => root.render(createElement(Probe, { account: owner, size }))),
    submit: async term => {
      await act(() => current.search.setDraft(term));
      await act(() => current.search.submit(value => prepareSearch('{"query":""}', value)));
    },
  };
  function Probe({ account, size }) {
    const search = useWeeklySearch(account, true);
    current.search = search;
    current.page = useDiscoveryPage(initial, JSON.stringify({ query: search.term, size }), !search.term && !size, 20, search.refresh, search.prepared);
    return null;
  }
  api.reads = [];
  api.onRead = null;
  api.hidden = false;
  api.requests = [];
  const ledger = new Set();
  api.rpc = async (_, { p_request: id }) => {
    if (id) api.requests.push(id);
    const allowed = !id || ledger.has(id) || ledger.size < 5;
    if (allowed && id) ledger.add(id);
    if (api.loseResponse) { api.loseResponse = false; throw new Error('disconnected'); }
    return { data: { allowed, remaining: 5 - ledger.size } };
  };
  await current.render(owner);
  return current;
}

test('repeating the active query refreshes the first page on a single weekly credit', async t => {
  const view = await mount(t, 'customer');
  for (const term of ['shirt', ' shirt ']) {
    await view.submit(term);
    assert.equal(view.page.loading, false);
    await act(() => new Promise(resolve => setTimeout(resolve, 160)));
    assert.equal(view.search.remaining, 4);
    assert.equal(view.page.data.products[0].id, api.requests.length);
  }
  assert.equal(api.reads.length, 2);
  assert.equal(api.requests.length, 2);
  assert.equal(api.requests[0], api.requests[1]);
  assert.deepEqual(api.reads[1], { filters: { query: 'shirt' }, after: undefined });
  for (const term of ['bag', 'coat', 'dress', 'hat']) await view.submit(term);
  const refresh = view.search.refresh;
  await view.submit('sixth');
  assert.equal(view.search.message, 'limit');
  assert.equal(view.search.refresh, refresh);
  await view.submit('hat');
  assert.equal(view.search.message, null);
  assert.equal(view.search.remaining, 0);
  assert.notEqual(view.search.refresh, refresh);
});

test('network retry and Back retain the ID, clearing and account changes discard it', async t => {
  const view = await mount(t, 'customer');
  api.loseResponse = true;
  await view.submit('قميص');
  assert.equal(view.search.message, 'error');
  await view.submit('قميص');
  assert.equal(view.search.remaining, 4);
  const state = { account: 'customer', term: view.search.term, searchRequestId: view.search.requestId,
    category: null, price: '', available: false, size: '', limit: 20, offset: 0,
    attributes: { color: '', fabric: '', pattern: '', piece_type: '' } };
  assert.equal(parseReturnState(state, 'other'), null);
  assert.equal(parseReturnState({ ...state, searchRequestId: 'invalid' }, 'customer').searchRequestId, undefined);
  const saved = parseReturnState(state, 'customer');
  await act(() => view.search.restoreTerm(saved.term, saved.searchRequestId));
  await view.submit('قميص');
  assert.equal(new Set(api.requests).size, 1);
  await act(() => view.search.clear());
  await view.submit('قميص');
  assert.equal(new Set(api.requests).size, 2);
  await view.render('other');
  assert.equal(view.search.term, '');
  await view.submit('قميص');
  assert.equal(new Set(api.requests).size, 3);
});

test('guest refresh rechecks visibility every time', async t => {
  const view = await mount(t, null);
  await view.submit('shirt');
  const before = view.search.refresh;
  await view.submit('shirt');
  assert.notEqual(view.search.refresh, before);
  api.hidden = true;
  await view.submit('shirt');
  assert.equal(view.search.message, 'login');
  assert.equal(view.search.term, '');
  assert.deepEqual(api.requests, []);
});

test('switching size twice during debounce does not resurrect prior results for that size', async t => {
  const view = await mount(t, null);
  await view.filter('L');
  await act(() => new Promise(resolve => setTimeout(resolve, 170)));
  assert.equal(view.page.data.products[0].id, 1);
  await view.filter('S');
  await view.filter('L');
  assert.equal(view.page.loading, true);
  assert.equal(view.page.data, null);
  await act(() => new Promise(resolve => setTimeout(resolve, 170)));
  assert.equal(view.page.data.products[0].id, 2);
  assert.deepEqual(api.reads.map(r => r.filters.size), ['L', 'L']);
});

test('a slow response for an abandoned filter cannot replace the selected size', async t => {
  const view = await mount(t, null);
  const slow = Promise.withResolvers();
  let slowSignal;
  api.onRead = ({ size }, signal) => {
    if (size === 'S') { slowSignal = signal; return slow.promise; }
    return { products: [{ id: size }], stores: [] };
  };
  await view.filter('S');
  await act(() => new Promise(resolve => setTimeout(resolve, 170)));
  assert.equal(slowSignal.aborted, false);
  await view.filter('XL');
  assert.equal(slowSignal.aborted, true);
  await act(() => new Promise(resolve => setTimeout(resolve, 170)));
  assert.equal(view.page.data.products[0].id, 'XL');
  await act(async () => { slow.resolve({ products: [{ id: 'S' }], stores: [] }); });
  assert.equal(view.page.data.products[0].id, 'XL');
});

test('only valid 499/500 searches consume a credit; 501 and failed first pages do not', async t => {
  const view = await mount(t, 'customer');
  for (const size of [499, 500, 501]) await view.submit('ف'.repeat(size));
  assert.equal(view.search.message, 'long');
  assert.equal(api.reads.length, 2);
  assert.equal(api.requests.length, 2);
  api.onRead = () => { throw Error('unavailable'); };
  await view.submit('pants');
  assert.equal(view.search.message, 'error');
  assert.equal(api.requests.length, 2);
  assert.equal(view.search.remaining, 3);
});
