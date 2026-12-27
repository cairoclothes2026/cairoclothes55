import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const fixture = 'data:text/javascript,export const api={};export const createSupabaseBrowserClient=()=>api.db';
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === '@/lib/supabase') return next(fixture, context);
    if (id === './saved-pieces-state') return next(id + '.ts', context);
    return next(id, context);
  },
});
const { api } = await import(fixture);
const { useSavedPieces } = await import('../lib/use-saved-pieces.ts');
hooks.deregister();

// Exercise the actual hook and PostgREST range handling with an offline transport.
async function mount(t) {
  const doc = Object.assign(new EventTarget(), { nodeType: 9, documentElement: {} });
  globalThis.window = doc.defaultView = { document: doc, HTMLIFrameElement: class {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 1, tagName: 'DIV', ownerDocument: doc }));
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    delete api.db;
  });
  const view = {
    reads: [],
    render: owner => act(async () => root.render(createElement(Probe, { owner }))),
    ids: () => view.page.pieces.map(piece => piece.product_id),
  };
  function Probe({ owner }) {
    view.page = useSavedPieces(owner);
    return null;
  }
  api.db = createClient('https://favorites.invalid', 'test', {
    accessToken: async () => null, db: { retry: false },
    global: {
      async fetch(input, init) {
        const { pathname, searchParams: q } = new URL(input);
        const owner = q.get('profile_id').slice(3);
        const start = Number(q.get('offset')), limit = Number(q.get('limit'));
        view.reads.push({ owner, start, limit, pathname, order:q.get('order'), fields:q.get('select'), signal:init.signal });
        if (view.pause) await view.pause.promise;
        if (view.fail) return Response.json({message:'offline'}, {status:503});
        const total = owner === 'a' ? 29 : 3;
        return Response.json(Array.from({length:total}, (_, i) => {
          const id = owner + i;
          return { product_id:id, product:{id,store:{phone:'test'}} };
        }).slice(start, start + limit));
      },
    },
  });
  await view.render('a');
  return view;
}

test('favorites join 24 cards, retain those cards on failure and resume from the same offset', async t => {
  const view = await mount(t);
  assert.equal(view.reads.length,1);
  assert.equal(view.reads[0].pathname,'/rest/v1/favorites');
  assert.equal(view.reads[0].order,'created_at.desc,product_id.asc');
  assert.match(view.reads[0].fields,/product:products.*store:stores/);
  assert.equal(view.page.hasMore,true);
  const ids = Array.from({length:29},(_, i) => 'a' + i);
  assert.deepEqual(view.ids(),ids.slice(0,24));
  view.fail = true;
  await act(() => view.page.loadMore());
  assert.equal(view.page.loadError,true);
  assert.equal(view.page.loading,false);
  assert.equal(view.page.hasMore,false);
  assert.deepEqual(view.ids(),ids.slice(0,24));
  view.fail = false;
  await act(() => view.page.retry());
  assert.deepEqual(view.ids(),ids);
  assert.equal(view.page.loadError,false);
  assert.equal(view.page.hasMore,false);
  assert.deepEqual(view.reads.map(r => [r.owner,r.start,r.limit]),[['a',0,24],['a',24,24],['a',24,24]]);
});

test('an abandoned favorites request cannot overwrite another owner or revive a previous session', async t => {
  const view = await mount(t);
  const stalled = Promise.withResolvers();
  view.pause = stalled;
  await act(() => view.page.loadMore());
  assert.equal(view.page.loading,true);
  assert.equal(view.ids().length,24);
  const signal = view.reads.at(-1).signal;
  view.pause = null;
  await view.render('b');
  assert.equal(signal.aborted,true);
  assert.deepEqual(view.ids(),['b0','b1','b2']);
  await view.render(null);
  assert.deepEqual(view.ids(),[]);
  await view.render('a');
  await act(async () => stalled.resolve());
  assert.deepEqual(view.ids(),Array.from({length:24},(_, i) => 'a' + i));
  assert.deepEqual(view.reads.map(r => [r.owner,r.start]),[['a',0],['a',24],['b',0],['a',0]]);
});
