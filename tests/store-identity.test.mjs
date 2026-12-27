import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('store identity is read only in both languages, without a rename endpoint', () => {
  const panel = readFileSync('components/StoreProductManager.tsx', 'utf8');
  assert.doesNotMatch(panel, /saveStoreName|storeName(?:Ar|En)Draft|store-name|savingStoreName/);
  assert.match(panel, /لتعديل الاسم أو الوصف تواصل مع الإدارة/);
  assert.match(panel, /To change the store name or description/);
  assert.match(panel, /mailto:cairoclothes2026@gmail.com/);
  assert.match(panel, /saveStoreLocation/);
  assert.match(panel, /StoreAddressForm/);
  assert.equal(existsSync('app/api/merchant/store-name/route.ts'), false);
});
