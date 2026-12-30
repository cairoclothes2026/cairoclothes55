import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Suspense, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import * as legal from '../lib/legal.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const guidePath = 'app/[locale]/delete-account/page.tsx';

// No database, account session, browser or network needed to render the guide.
function load(path, modules) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  const imports = { 'react/jsx-runtime': jsx, '@/lib/legal': legal, ...modules };
  new Function('require', 'exports', 'fetch', outputText)(id => {
    assert.ok(Object.hasOwn(imports, id), 'Unexpected dependency ' + id);
    return imports[id];
  }, exports, () => assert.fail('Public help must not call the account API'));
  return exports;
}

const draftPath = 'app/[locale]/delete-account/DeletionRequest.tsx';
function requestComponent(ready) {
  return load(draftPath, {
    react: { useState: () => [null, () => {}], useSyncExternalStore: (_, browser, server) => ready ? browser() : server() },
    './request.module.css': { default: {} },
  });
}

const guide = load(guidePath, {
  './DeletionRequest': requestComponent(false),
  'next/navigation': { notFound: () => { throw new Error('not found'); } },
  '@/lib/site-seo': { localizedAlternates: (_, path) => ({ canonical: path }) },
  './guide.module.css': { default: { help: 'help', guide: 'guide' } },
});

for (const locale of ['ar', 'en']) {
  test('Optional deletion draft stays local and has no page submission fields, ' + locale, () => {
    const { DeletionRequest, prepareDraft } = requestComponent(true);
    const props = { locale, support: 'support@example.test', subject: 'Account removal' };
    const form = renderToStaticMarkup(createElement(DeletionRequest, props));
    assert.match(form, /<form id="deletion-request"/);
    assert.match(form, /<input[^>]*type="email"[^>]*required/);
    assert.match(form, /<select id="deletion-role"[^>]*required/);
    assert.match(form, /type="reset"/);
    assert.doesNotMatch(form, / (?:action|name)=|\/api\//);
    assert.doesNotMatch(read(draftPath), /fetch\(|localStorage|sessionStorage|document\.cookie|navigator\.sendBeacon/);
    for (const type of ['shopper','merchant','unknown']) {
      const address = 'reader+help&note@example.test';
      const draft = prepareDraft(props, address, type);
      const target = new URL(draft.href);
      assert.equal(target.protocol, 'mailto:');
      assert.equal(target.pathname, props.support);
      assert.deepEqual([...target.searchParams.keys()], ['subject', 'body']);
      assert.equal(target.searchParams.get('subject'), props.subject);
      assert.equal(target.searchParams.get('body').replaceAll('\r\n', '\n'), draft.body);
      assert.ok(draft.body.includes(address));
      if (type === 'merchant') assert.ok(draft.body.includes(locale === 'ar' ? 'تاجر' : 'Merchant'));
    }
    for (const address of ['', 'bad', 'a@example.test\r\ncc:another@example.test', 'a'.repeat(260) + '@example.test']) {
      assert.equal(prepareDraft(props, address, 'shopper'), null);
    }
    assert.equal(prepareDraft(props, 'reader@example.test', 'invalid'), null);
  });
  test('Public account deletion guide and footer, ' + locale, async () => {
    const ar = locale === 'ar';
    const props = { params: Promise.resolve({ locale }) };
    const html = renderToStaticMarkup(await guide.default(props));
    const meta = await guide.generateMetadata(props);
    assert.ok(html.includes('dir="' + (ar ? 'rtl' : 'ltr') + '" lang="' + locale + '"'));
    assert.ok(html.includes('<h1>' + meta.title + '</h1>'));
    assert.ok(html.includes(ar ? 'لا يحذف حسابك' : 'does not delete your account'));
    assert.doesNotMatch(html, /<(?:form|button|input|script)\b|\/api\/|javascript:/);
    for (const route of ['login', 'account', 'store-dashboard', 'join-store', 'privacy']) {
      assert.ok(html.includes('href="/' + locale + '/' + route + '"'), route);
      assert.ok(read('app/[locale]/' + route + '/page.tsx'));
    }
    assert.ok(html.includes('href="#deletion-help"') && html.includes('id="deletion-help"'));
    const mail = new URL(html.match(/href="(mailto:[^"]+)"/)[1]);
    assert.equal(mail.pathname, 'cairoclothes2026@gmail.com');
    assert.ok(legal.LEGAL_DOCUMENTS.privacy.sections.some(section => section.body[locale].includes(mail.pathname)));
    assert.equal(mail.searchParams.get('subject'), ar ? 'طلب حذف حساب كايرو كلوثز' : 'Cairo Clothes account deletion request');
    assert.ok(html.includes(ar ? 'لا ترسل كلمة المرور' : 'Never send your password'));
    assert.ok(html.includes(ar ? 'لا يمكن التراجع' : 'cannot undo'));
    assert.ok(html.includes(ar ? '٢٧ ديسمبر ٢٠٢٦' : '27 December 2026'));
    for (const [component, labels] of [
      ['StoreProductManager', ar ? ['بيانات المحل', 'تغيير كلمة مرور الحساب'] : ['Store details', 'Change account password']],
      ['AccountDeletion', ar ? ['حذف الحساب نهائيًا', 'متابعة الحذف'] : ['Permanently delete account', 'Continue deletion']],
    ]) {
      const source = read('components/' + component + '.tsx');
      for (const label of labels) assert.ok(source.includes(label) && html.includes(label), label);
    }
    const { StorefrontFooter } = load('components/StorefrontFooter.tsx', {
      react: { Suspense },
      'next/navigation': { usePathname: () => '/' + locale + '/delete-account' },
      '@/lib/home-path': { homePath: lang => lang === 'ar' ? '/' : '/en' },
      '@/lib/catalog': { t: (lang, arabic, english) => lang === 'ar' ? arabic : english },
    });
    const footer = renderToStaticMarkup(StorefrontFooter({ locale }));
    assert.ok(footer.includes('href="/' + locale + '/delete-account"'));
    assert.ok(footer.includes('href="/' + (ar ? 'en' : 'ar') + '/delete-account"'));
  });
}

test('Public deletion help rejects an unsupported locale without redirecting to sign-in', async () => {
  const props = { params: Promise.resolve({ locale: 'xx' }) };
  await assert.rejects(guide.default(props), /not found/);
  await assert.rejects(guide.generateMetadata(props), /not found/);
});
