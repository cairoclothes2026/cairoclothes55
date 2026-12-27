import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import * as legal from '../lib/legal.ts';

// Render the actual public documents and deletion confirmation offline.
function loadComponent(name, hooks = {}) {
  const source = readFileSync(new URL('../components/' + name + '.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const modules = {
    react: hooks, 'react/jsx-runtime': jsx, '@/lib/legal': legal,
    './Consent.module.css': { default: { notice: 'notice' } },
  };
  const output = {};
  new Function('require', 'exports', outputText)(id => modules[id] ?? {}, output);
  return output[name];
}

const LegalDocumentPage = loadComponent('LegalDocumentPage');
const LegalConsentControl = loadComponent('LegalConsentControl');

test('registration redirects never reuse earlier notices, missing dates or expired choices', async () => {
  const saved = new Map();
  const storage = {
    getItem: k => saved.get(k) ?? null, removeItem: k => saved.delete(k),
    setItem: (k,v) => saved.set(k,v), key: i => [...saved.keys()][i], get length() { return saved.size; },
  };
  const code = readFileSync(new URL('../lib/legal-registration.ts',import.meta.url),'utf8');
  const api = {};
  new Function('require','exports','localStorage',ts.transpileModule(code,{
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText)(() => legal,api,storage);
  const id = await api.saveRegistrationIntent({ accountType:'merchant', locale:'ar', provider:'google' });
  const user = { app_metadata:{ provider:'google' } };
  const entry = await api.readRegistrationIntent(id,user);
  assert.equal(entry.version,legal.LEGAL_VERSION);
  assert.equal(await api.readRegistrationIntent(id,{ app_metadata:{provider:'facebook'} }),null);
  for (const change of [{version:'2026-11-23-v2'}, {createdAt:undefined}, {createdAt:Date.now()+60000}, {createdAt:Date.now()-7200000}]) {
    storage.setItem('cc.legal.registration.' + id, JSON.stringify({...entry,...change}));
    assert.equal(await api.readRegistrationIntent(id,user),null);
    assert.equal(storage.length,0);
  }
});

test('admin deletion distinguishes legacy evidence and store-only deletion', () => {
  const Dialog = loadComponent('AdminDeletionDialog', {
    useState: () => ['',()=>{}], useId: () => 'id', useRef: () => ({ current:null }), useEffect() {},
  });
  for (const locale of ['ar','en']) for (const [kind,includesOwner,hasAccount] of [
    ['store',false,false],['store',true,true],['shopper',false,true],
  ]) {
    const html = renderToStaticMarkup(Dialog({ locale,kind,includesOwner,names:['Example'] }));
    assert.equal(/الإثباتات الجديدة|New evidence/.test(html),hasAccount);
    assert.equal(/سجلات الإصدارات السابقة|Records from earlier versions/.test(html),hasAccount);
    assert.match(html, /<button [^>]*disabled=/);
  }
});

test('every bilingual document matches the version and digest registered by the privacy migration', () => {
  const migration = new URL('../supabase/migrations/20261227175150_minimize_consent_evidence.sql', import.meta.url);
  const sql = readFileSync(migration, 'utf8').replace(/\s+/g, '');
  const version = legal.LEGAL_VERSION;
  const expected = ['terms', 'privacy', 'merchant-agreement', 'product-policy'];
  assert.deepEqual(Object.keys(legal.LEGAL_DOCUMENTS).sort(), expected.sort());
  for (const id of expected) {
    const { title, intro, sections } = legal.LEGAL_DOCUMENTS[id];
    // The serialized keys and their order are part of the 0019 document format.
    const payload = JSON.stringify({ id, version, title, intro, sections });
    const digest = createHash('sha256').update(payload, 'utf8').digest('hex');
    assert.ok(sql.includes(`('${id}','${version}','${digest}')`), 'Document mismatch: ' + id);
  }
});

for (const locale of ['ar', 'en']) {
  const ar = locale === 'ar';
  test(locale + ' notice distinguishes new records, exceptional holds, legacy evidence and backups', () => {
    const html = renderToStaticMarkup(LegalDocumentPage({ locale, documentId: 'privacy' }));
    assert.ok(html.includes(legal.LEGAL_VERSION));
    assert.ok(html.includes('dateTime="' + legal.LEGAL_VERSION.slice(0, 10) + '"'));
    assert.match(html, ar ? /٢٧ ديسمبر ٢٠٢٦/ : /27 December 2026/);
    assert.match(html, ar ? /لا ننسخ إلى هذا السجل اسمك/ : /We do not copy your name/);
    assert.match(html, ar ? /كل ٩٠ يومًا/ : /every 90 days/);
    assert.match(html, ar ? /لم تُحدّد بعد مدة نهائية/ : /yet to set a retention period/);
    assert.match(html, ar ? /سجلات حسابات حُذفت بالفعل/ : /accounts already deleted/);
    assert.match(html, ar ? /نعيد تطبيق قرارات الحذف/ : /reapply deletions/);
    assert.match(html, ar ? /سحب الموافقة لا يعني حذف حسابك/ : /Withdrawing consent does not delete your account/);
    assert.doesNotMatch(html, /بعد الحذف يبقى إثبات محدود|After deletion, limited acceptance evidence remains/);
    for (const { heading } of legal.LEGAL_DOCUMENTS.privacy.sections) {
      assert.ok(html.includes('>' + heading[locale] + '</a>'));
      assert.ok(html.includes('<h2>' + heading[locale] + '</h2>'));
    }
  });

  for (const accountType of ['customer', 'merchant']) {
    test(locale + ' ' + accountType + ' registration and deletion both explain the applicable notice', () => {
      const href = 'href="/' + locale + '/privacy"';
      const registration = renderToStaticMarkup(LegalConsentControl({ locale, accountType, checked: false }));
      assert.ok(registration.includes(href));
      assert.match(registration, ar ? /وأقر بالاطلاع/ : /I acknowledge/);
      assert.doesNotMatch(registration, / checked=/);
      assert.equal(registration.match(/<a /g).length, accountType === 'merchant' ? 4 : 2);

      const status = { eligible: true, account_type: accountType, pending: false, recent_authentication: true };
      const state = [status, false, true]; // Eligible, unchecked, expanded.
      const AccountDeletion = loadComponent('AccountDeletion', {
        useState: initial => [state.length ? state.shift() : initial, () => {}],
        useEffect() {}, useId: () => 'delete',
      });
      const html = renderToStaticMarkup(AccountDeletion({ locale, accountType }));
      assert.ok(html.includes(href));
      assert.match(html, accountType === 'merchant' ? /stores you own alone|المحلات التي تملكها وحدك/ : /favorites|مفضلاتك/);
      assert.match(html, ar ? /سجلات اختياراتك الجديدة/ : /new records of your choices/);
      assert.match(html, ar ? /لحين تحديد مدة الاحتفاظ بها/ : /pending a retention decision/);
      assert.match(html, ar ? /الاسم والبريد/ : /name, email/);
      assert.doesNotMatch(html, /يبقى في سجل محدود|A limited record of terms/);
      assert.match(html, /<button [^>]*disabled=/);
    });
  }
}
