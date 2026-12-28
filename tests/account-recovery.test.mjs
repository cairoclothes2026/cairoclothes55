import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { NextRequest } from 'next/server.js';
import ts from 'typescript';
import { authFailure, isAuthRateLimit, isEmailUnconfirmed, registrationEmailNotice } from '../lib/auth-feedback.ts';
import { sessionCookieOptions } from '../lib/session-cookies.ts';
import * as recovery from '../lib/recovery-session.ts';

// No network or real identities. The callback receives the same shape of
// verified response that the SDK returns after a successful PKCE exchange.
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next(id + '.js', context);
    if (id === '@/lib/supabase-server') return {
      shortCircuit: true,
      url: 'data:text/javascript,export const createSupabaseServerClient = async () => ({auth:globalThis.mockRecoveryAuth});',
    };
    if (id.startsWith('@/lib/')) return next(new URL('../' + id.slice(2) + '.ts', import.meta.url).href, context);
    return next(id, context);
  },
});
const { GET } = await import('../app/auth/callback/route.ts');
hooks.deregister();

const user = { id: 'current-user' };
const origin = 'https://catalog.example';
const session = 'current-session';
function provider(overrides = {}) {
  return {
    getUser: async () => ({ data: { user } }),
    getClaims: async () => ({ data: { claims: { sub: user.id, session_id: session } } }),
    exchangeCodeForSession: async () => ({
      data: { user, session: {access_token: 'test-only'}, redirectType: 'recovery' },
    }),
    ...overrides,
  };
}

async function callback(next, auth = provider(), extra = {}) {
  globalThis.mockRecoveryAuth = auth;
  const params = new URLSearchParams({ code: 'test-only', next, ...extra });
  try {
    return await GET(new NextRequest(origin + '/auth/callback?' + params));
  } finally {
    delete globalThis.mockRecoveryAuth;
  }
}

const source = readFileSync(new URL('../app/[locale]/reset-password/page.tsx', import.meta.url), 'utf8');
const pageCode = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
}).outputText;

async function resetForm(marker, status, auth = provider()) {
  const modules = {
    'next/headers': { cookies: async () => ({ get: () => ({ value: marker }) }) },
    'next/navigation': { notFound: () => assert.fail('Unexpected route') },
    'react/jsx-runtime': { jsx: (_, props) => props },
    '@/components/PasswordRecovery': { PasswordRecovery: 'form' },
    '@/lib/supabase-server': { createSupabaseServerClient: async () => ({ auth }) },
    '@/lib/recovery-session': recovery,
    '@/lib/auth-feedback': { isAuthRateLimit },
  };
  const exports = {};
  new Function('require', 'exports', pageCode)(id => modules[id], exports);
  return exports.default({ params: { locale: 'ar' }, searchParams: { auth: status } });
}

test('recovery exchanges scope the marker to the Arabic destination and keep it out of the form', async () => {
  const r = await callback('/en/reset-password');
  assert.equal(r.headers.get('location'), origin + recovery.recoveryPath);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  const cookie = r.cookies.get(recovery.recoveryCookie);
  assert.equal(cookie.path, recovery.recoveryPath);
  assert.equal(cookie.maxAge, 600);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'lax');
  const valid = await resetForm(cookie.value);
  assert.equal(valid.mode, 'reset');
  assert.ok(!JSON.stringify(valid).includes(session));
  assert.equal((await resetForm(undefined)).mode, 'invalid');
  assert.equal((await resetForm('earlier-session')).mode, 'invalid');
});

test('failed or repeated callbacks never unlock an old form and never forward provider details', async () => {
  for (const err of [{ status: 400 }, { code: 'flow_state_expired' }, { status: 429 }]) {
    const r = await callback(recovery.recoveryPath, provider({
      exchangeCodeForSession: async () => ({ error: { ...err, message: 'private email' } }),
    }));
    const target = new URL(r.headers.get('location'));
    assert.equal(r.headers.has('set-cookie'), false);
    assert.equal(target.search, err.status === 429 ? '?auth=limited' : '?auth=error');
    assert.notEqual((await resetForm(session, target.searchParams.get('auth'))).mode, 'reset');
  }
  const r = await callback(recovery.recoveryPath, provider(), { error: 'access_denied', error_description: 'private' });
  assert.equal(r.headers.get('location'), origin + recovery.recoveryPath + '?auth=error');
  assert.equal(r.headers.has('set-cookie'), false);
});

test('normal sign-in cannot create a reset marker and continuation parameters are constrained', async () => {
  const normal = provider({ exchangeCodeForSession: async () => ({ data: {user, redirectType: null} }) });
  const reset = await callback('/ar/reset-password', normal);
  assert.equal(reset.headers.has('set-cookie'), false);
  assert.equal(reset.headers.get('location'), origin + recovery.recoveryPath + '?auth=error');
  for (const next of ['https://outside.invalid/ar/admin', '//outside.invalid/ar/login', '/ar/account?next=abc',
    '/ar/auth/continue?accountType=merchant&accountType=customer', '/ar/auth/continue?unknown=1', '/en/admin#extra']) {
    assert.equal((await callback(next, normal)).headers.get('location'), origin + '/ar/login');
  }
  const suffix = '?accountType=merchant&emailOtp=google&legalIntent=11111111-2222-4333-8444-555555555555';
  assert.equal((await callback('/en/auth/continue' + suffix, normal)).headers.get('location'), origin + '/ar/auth/continue' + suffix);
  assert.equal((await callback('/ar/admin', normal)).headers.get('location'), origin + '/ar/admin');
});

test('a signed-out user or a changed account or session cannot submit an earlier form', async () => {
  const {formId} = await resetForm(session);
  for (const changes of [
    { getUser: async () => ({data:{ user: null }}) },
    { getUser: async () => ({data:{ user:{ id:'other-user' } }}) },
    { getClaims: async () => ({data:{ claims:{ sub:user.id, session_id:'new-session' } }}) },
  ]) {
    const auth = provider({ ...changes, updateUser: () => assert.fail('unexpected write') });
    assert.equal(await recovery.completeRecovery(auth, formId, 'unused-value'), 'invalid');
  }
});

test('reset success ends the local session and reports sign-out failure separately', async () => {
  const { formId } = await resetForm(session);
  let updates = 0;
  const auth = provider({
    updateUser: async () => { updates++; return {error:null}; },
    signOut: async ({scope}) => { assert.equal(scope,'local'); return {error:null}; },
  });
  assert.equal(await recovery.completeRecovery(auth, formId, 'test-only'), 'done');
  auth.signOut = async () => { throw new Error('offline'); };
  assert.equal(await recovery.completeRecovery(auth, formId, 'test-only'), 'logout_required');
  assert.equal(updates, 2);
});

test('limits and connection failures have localized, non-identifying feedback', () => {
  for (const lang of ['ar','en']) {
    for (const reason of [{ status:429 }, {code:'over_email_send_rate_limit'}, {code:'over_request_rate_limit'}, {status:503}]) {
      const text = authFailure(lang,{ ...reason, message:'private@example.invalid' },'fallback');
      assert.notEqual(text, 'fallback');
      assert.ok(!text.includes('private@example.invalid'));
      assert.equal(/[\u0600-\u06ff]/.test(text), lang === 'ar');
    }
    assert.equal(authFailure(lang, { code:'invalid_credentials' },'generic'), 'generic');
    const unconfirmed = authFailure(lang, { code:'email_not_confirmed', status:400, message:'private@example.invalid' }, 'generic');
    assert.match(unconfirmed, lang === 'ar' ? /لم تؤكد بريدك/ : /not confirmed yet/);
    assert.ok(!unconfirmed.includes('private@example.invalid'));
    assert.doesNotMatch(registrationEmailNotice(lang), /already registered|مسجّل بالفعل/);
  }
  assert.equal(isEmailUnconfirmed({ code:'invalid_credentials' }), false);
  assert.equal(isEmailUnconfirmed(null), false);
  assert.equal(sessionCookieOptions().sameSite, 'lax');
});
