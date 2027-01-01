import test from 'node:test';
import assert from 'node:assert/strict';
import { policy, previewOrigin } from '../scripts/browser-qa.mjs';

const local = 'http://127.0.0.1:8301';
const catalog = 'https://njngevsrmxecrpwfhzdx.supabase.co';
test('Full browser journeys accept a clean loopback origin only', () => {
  assert.equal(previewOrigin(local + '/'), local);
  for (const url of ['https://cairoclothes.com', 'http://127.0.0.1.example.com',
    local + '/admin', local + '?mode=admin', 'http://guest@127.0.0.1:8301']) {
    assert.throws(() => previewOrigin(url));
  }
});
test('Read-only browser scenarios permit public catalog reads and discard telemetry', () => {
  const request = (path, method = 'GET', type = '') => policy(local, local + path, method, type);
  assert.equal(request('/en/about'), 'read');
  assert.equal(request('/api/catalog/page', 'POST', 'application/json'), 'read');
  assert.equal(request('/api/catalog/page', 'POST', 'text/plain'), 'block');
  assert.equal(request('/api/ui-timing', 'POST'), 'discard');
  assert.equal(request('/api/admin/health'), 'block');
  assert.equal(request('/auth/callback'), 'block');
  assert.equal(request('/ar/login', 'POST'), 'block');
  assert.equal(policy(local, catalog + '/rest/v1/rpc/catalog_page', 'POST'), 'read');
  assert.equal(policy(local, catalog + '/rest/v1/products', 'PATCH'), 'block');
  assert.equal(policy(local, catalog + '/auth/v1/signup', 'POST'), 'block');
  assert.equal(policy(local, 'https://wa.me/123', 'GET'), 'block');
});
