import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { productImageMaxBytes } from '../lib/product-image.ts';

// Call the real handlers directly. No Proxy, network access or real accounts.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === '@/lib/supabase-server') {
      const client = 'export const createSupabaseServerClient = () => globalThis.serverGuardDb';
      return { url: 'data:text/javascript,' + encodeURIComponent(client), shortCircuit: true };
    }
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name === 'next/server' ? 'next/server.js' : name, context);
  },
});
const stores = await import('../app/api/admin/store-applications/route.ts');
const shoppers = await import('../app/api/admin/shopper-accounts/route.ts');
const products = await import('../app/api/merchant/products/route.ts');
const account = await import('../app/api/account/delete/route.ts');
hooks.deregister();

const base = 'https://shop.invalid';
function request(path, options = {}) {
  const nextUrl = new URL('/api/' + path, base);
  return Object.assign(new Request(nextUrl, options), { nextUrl });
}

function session(t, user = null) {
  const db = { auth: { getUser: async () => ({ data: { user }, error: null }) } };
  globalThis.serverGuardDb = db;
  t.after(() => { delete globalThis.serverGuardDb; });
  return db;
}

test('private data handlers reject signed-out reads without Proxy', async t => {
  session(t);
  for (const [route, path] of [[stores, 'admin/store-applications'], [shoppers, 'admin/shopper-accounts'],
    [products, 'merchant/products'], [account, 'account/delete']]) {
    assert.equal((await route.GET(request(path))).status, 401, path);
  }
});

test('admin access depends on the database session check, not client metadata', async t => {
  const db = session(t, { id: 'test', user_metadata: { role: 'admin' } });
  const calls = [];
  db.rpc = async name => { calls.push(name); return { data: false }; };
  assert.equal((await stores.GET(request('admin/store-applications'))).status, 403);
  assert.equal((await shoppers.GET(request('admin/shopper-accounts'))).status, 403);
  assert.deepEqual(calls, ['is_platform_admin', 'is_platform_admin']);
});

test('oversized product forms stop before parsing beyond the limit, even without Content-Length', async t => {
  session(t, { id: 'merchant' });
  const limit = productImageMaxBytes + 64 * 1024;
  for (const declared of [true, false]) {
    let cancelled = false;
    const headers = { origin: base, 'content-type': 'multipart/form-data; boundary=test' };
    if (declared) headers['content-length'] = String(limit + 1);
    let sent = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (++sent > 3) return controller.close();
        controller.enqueue(new Uint8Array(sent === 1 ? limit : 1));
      },
      cancel() { cancelled = true; },
    });
    const req = request('merchant/products', { method: 'POST', headers, body, duplex: 'half' });
    const result = await products.POST(req);
    assert.equal(result.status, 413);
    assert.equal(req.bodyUsed, !declared);
    if (!declared) assert.equal(cancelled, true);
  }
});
