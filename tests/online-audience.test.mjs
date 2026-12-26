import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import {
  allowedPanel, initialPreview, loadPreview, managedShops, panelOrders, storePreview,
} from '../lib/online-preview.ts';

const customer = { userId: 'a', role: 'customer', stores: [] };
const merchant = { userId: 'm', role: 'merchant', stores: [{ id: 'mine', areaId: 'nasr-city', name: { ar: 'متجري', en: 'My shop' } }] };
const admin = { userId: 'z', role: 'admin', stores: [] };
const orders = [{ customerId: 'a', shopId: 'theirs' }, { customerId: 'b', shopId: 'mine' }];

test('each audience sees only its own tabs, stores and demo orders', () => {
  const panels = access => ['browse', 'orders', 'merchant', 'admin'].filter(p => allowedPanel(access, p));
  assert.deepEqual(panels(null), ['browse']);
  assert.deepEqual(panels(customer), ['browse', 'orders']);
  assert.deepEqual(panels(merchant), ['browse', 'merchant']);
  assert.deepEqual(panels({ ...merchant, stores: [] }), ['browse']);
  assert.deepEqual(panels(admin), ['browse', 'admin']);
  assert.deepEqual(managedShops(merchant, [{ id: 'theirs', items: ['private'] }]), [{ ...merchant.stores[0], items: [] }]);
  assert.deepEqual(panelOrders(null, 'orders', orders), []);
  assert.deepEqual(panelOrders(customer, 'admin', orders), []);
  assert.deepEqual(panelOrders(customer, 'orders', orders), [orders[0]]);
  assert.deepEqual(panelOrders(merchant, 'merchant', orders, 'theirs'), []);
  assert.deepEqual(panelOrders(merchant, 'merchant', orders, 'mine'), [orders[1]]);
  assert.deepEqual(panelOrders(admin, 'admin', orders), orders);
});

test('preview storage cannot bleed across accounts, roles or guest sessions', () => {
  const storage = new Map([['cc-online-preview-v1', JSON.stringify({ orders, shops: [] })]]);
  globalThis.window = {
    sessionStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    dispatchEvent() {},
  };
  try {
    assert.equal(loadPreview(customer), initialPreview);
    const state = { shops: [], orders: [orders[0]] };
    storePreview(customer, state);
    assert.deepEqual(loadPreview(customer), state);
    assert.equal(loadPreview(null), initialPreview);
    assert.equal(loadPreview({ ...customer, userId: 'b' }), initialPreview);
    assert.equal(loadPreview({ ...merchant, userId: 'a' }), initialPreview);
    assert.deepEqual(loadPreview(customer), state);
  } finally {
    delete globalThis.window;
  }
});

const fixture = 'data:text/javascript,' + encodeURIComponent(`
  export const NextResponse = Response;
  export const db = {};
  export const createSupabaseServerClient = async () => db;
  export const hasAdminSession = async db => db.verified;
  export const legalRegistrationStatus = async db => ({ required: db.pendingConsent });
`);
const imports = new Set(['next/server', '@/lib/admin-session', '@/lib/legal-registration', '@/lib/supabase-server']);
const hooks = registerHooks({ resolve(id, context, next) {
  return next(imports.has(id) ? fixture : id, context);
} });
const { db } = await import(fixture);
const { GET } = await import('../app/api/online-stores/access/route.ts');
hooks.deregister();

test('server requires verified user, admin session or active own membership before returning privileges', async () => {
  async function read() {
    const res = await GET();
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.equal(res.status, 200);
    return res.json();
  }
  db.auth = { getUser: async () => ({ data: { user: null } }) };
  assert.equal(await read(), null);
  db.auth.getUser = async () => ({ data: { user: { id: 'm' } } });
  const rows = {
    profiles: [{ id: 'm', account_type: 'merchant', role: 'admin' }],
    store_members: [
      { profile_id: 'm', member_role: 'manager', store_id: 'mine' },
      { profile_id: 'm', member_role: 'owner', store_id: 'pending' },
      { profile_id: 'other', member_role: 'owner', store_id: 'theirs' },
    ],
    stores: [
      { id: 'mine', status: 'active', area_id: 'nasr-city', name_ar: 'متجري', name_en: 'My shop' },
      { id: 'pending', status: 'pending' }, { id: 'theirs', status: 'active' },
    ],
  };
  db.from = table => ({
    data: rows[table],
    select() { return this; },
    eq(k, v) { return this.in(k, [v]); },
    in(k, vs) { this.data = this.data.filter(r => vs.includes(r[k])); return this; },
    maybeSingle() { return { data: this.data[0] }; },
  });
  db.verified = false;
  assert.equal(await read(), null);
  db.verified = true;
  assert.deepEqual(await read(), { ...admin, userId: 'm' });
  rows.profiles[0].role = 'user';
  db.pendingConsent = true;
  assert.equal(await read(), null);
  db.pendingConsent = false;
  assert.deepEqual(await read(), merchant);
  rows.stores[0].status = 'disabled';
  assert.equal(await read(), null);
  rows.profiles[0].account_type = 'customer';
  assert.deepEqual(await read(), { ...customer, userId: 'm' });
  db.auth.getUser = async () => { throw new Error('unavailable'); };
  const unavailable = await GET();
  assert.equal(unavailable.status, 503);
  assert.equal(await unavailable.json(), null);
});
