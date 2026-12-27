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
  export const requestDiscoveryPage = async (filters, after, signal) => {
    const db = api;
    db.reads.push({ filters, after });
    if (db.read) return db.read(filters, after, signal);
    return { products: [{ id: db.reads.length }], stores: [] };
  };
`);
const hooks = registerHooks({
  resolve(id, context, next) {
    if (['./supabase', './search-settings', './discovery-request', './catalog-client'].includes(id)) return next(fixture, context);
    if (id.startsWith('./') && context.parentURL?.includes('/lib/')) id += '.ts';
    return next(id, context);
  },
});
const { api } = await import(fixture);
const { useWeeklySearch } = await import('../lib/use-weekly-search.ts');
const { useComparisonRecords, useDiscoveryLimit, useDiscoveryPage } = await import('../lib/use-discovery-page.ts');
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
    render: (account, ids = []) => act(async () => root.render(createElement(Probe, { account, ids }))),
    submit: async term => {
      await act(() => current.search.setDraft(term));
      await act(() => current.search.submit());
    },
  };
  function Probe({ account, ids }) {
    const search = useWeeklySearch(account, true);
    current.search = search;
    const key = JSON.stringify({ query: search.term });
    const [limit, setLimit] = useDiscoveryLimit(key, search.refresh);
    current.limit = limit;
    current.setLimit = setLimit;
    current.page = useDiscoveryPage(initial, key, !search.term, limit, search.refresh);
    current.comparison = useComparisonRecords(ids);
    return null;
  }
  api.reads = [];
  api.read = undefined;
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
    assert.equal(view.page.loading, true);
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

test('refreshing a multi-page search loads only its first page, while Back can restore more', async t => {
  const view = await mount(t, 'customer');
  api.read = (_, after) => ({
    products: Array.from({ length: 20 }, (_, i) => ({ id: (after?.[0] ?? 0) + i })),
    stores: [], discovery: { total: 40, after: after ? undefined : [20] },
  });
  await view.submit('shirt');
  await act(() => new Promise(resolve => setTimeout(resolve, 160)));
  await act(() => view.setLimit(40));
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));
  assert.equal(view.page.data.products.length, 40);
  await view.submit('shirt');
  assert.equal(view.limit, 20);
  await act(() => new Promise(resolve => setTimeout(resolve, 160)));
  assert.equal(view.page.loading, false);
  assert.equal(view.page.data.products.length, 20);
  assert.deepEqual(api.reads.map(r => r.after), [undefined, [20], undefined]);
  assert.equal(view.search.remaining, 4);

  await act(() => view.search.restoreTerm('shirt', view.search.requestId));
  await act(() => view.setLimit(40));
  await act(() => new Promise(resolve => setTimeout(resolve, 160)));
  await act(() => new Promise(resolve => setTimeout(resolve, 20)));
  assert.equal(view.page.data.products.length, 40);
  assert.equal(api.requests.length, 2);
});

test('a comparison retry clears the error and duplicate clicks cannot restart the read', async t => {
  const view = await mount(t, 'customer');
  const id = '12345678-1234-1234-1234-123456789abc';
  api.read = () => { throw new Error('offline'); };
  await view.render('customer', [id]);
  assert.equal(view.comparison.error, true);
  assert.equal(view.comparison.ready, false);
  const pending = Promise.withResolvers();
  api.read = () => pending.promise;
  const retry = view.comparison.retry;
  await act(() => retry());
  assert.equal(view.comparison.error, false);
  assert.equal(view.comparison.loading, true);
  await act(() => { retry(); view.comparison.retry(); });
  assert.equal(api.reads.length, 2);
  await act(() => pending.resolve({ products: [{ id }], stores: [] }));
  await act(() => retry());
  assert.equal(view.comparison.data.products[0].id, id);
  assert.equal(view.comparison.ready, true);
  assert.equal(view.comparison.loading, false);
  assert.equal(api.reads.length, 2);
});
