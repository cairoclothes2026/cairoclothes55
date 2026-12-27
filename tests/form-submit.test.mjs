import test from 'node:test';
import assert from 'node:assert/strict';
import { reportFieldError, submitOnce } from '../lib/form-submit.ts';
import { pendingFormIntent } from '../lib/store-application-intent.ts';
import { authFailure, createEmailCodeGuard, normalizeEmailCode } from '../lib/auth-feedback.ts';
import { SOCIAL_AUTH_PROVIDERS } from '../lib/auth-providers.ts';

test('the signup email challenge is configured for Google merchant creation only', () => {
  const required = SOCIAL_AUTH_PROVIDERS.flatMap(provider =>
    (provider.emailOtpOnSignupFor ?? []).map(account => [provider.id, account]));
  assert.deepEqual(required, [['google', 'merchant']]);
  assert.equal(normalizeEmailCode('١٢ ٣٤-۵۶'), '123456');
  assert.equal(normalizeEmailCode('12345678901'), '1234567890');
});

test('a rejected send permits retry, a delivered request has a cooldown, verification is exclusive', t => {
  let now = 100;
  t.mock.method(Date, 'now', () => now);
  const flow = createEmailCodeGuard();
  assert.equal(flow.begin('send'), 'ready');
  assert.equal(flow.begin('send'), 'busy');
  assert.equal(flow.begin('verify'), 'busy');
  flow.finish(false);
  assert.equal(flow.begin('send'), 'ready');
  flow.finish(true);
  assert.equal(flow.begin('verify'), 'ready');
  assert.equal(flow.begin('verify'), 'busy');
  assert.equal(flow.begin('send'), 'busy');
  flow.finish();
  now += 59_999;
  assert.equal(flow.begin('send'), 'wait');
  now++;
  assert.equal(flow.begin('send'), 'ready');
  flow.finish(true);
  assert.equal(flow.begin('send'), 'wait');
});

test('expired codes, rate limits and provider outages use distinct bilingual recovery messages', () => {
  for (const locale of ['ar', 'en']) {
    const messages = [{ code: 'otp_expired' }, { status: 429 }, { status: 503 }].map(reason =>
      authFailure(locale, { ...reason, message: 'do not display' }, 'fallback'));
    assert.equal(new Set(messages).size, 3);
    assert.match(messages[0], locale === 'ar' ? /انتهت/ : /expired/);
    assert.doesNotMatch(messages.join(' '), /do not display|fallback/);
  }
});

test('two submissions across rerenders start a single upload and a network retry uses the original intent', async () => {
  const form = {};
  const event = { currentTarget: form, preventDefault() { this.prevented = true; } };
  const actions = [];
  const slow = Promise.withResolvers();
  const started = Promise.withResolvers();
  const save = async () => {
    const intent = await pendingFormIntent('product', 'test-shop', ['draft', 'test-photo']);
    actions.push(intent.id);
    started.resolve();
    if (actions.length === 1) await slow.promise;
    intent.complete();
  };
  const first = submitOnce(event, save);
  // A render may allocate a new handler with the previous form still mounted.
  const otherClick = { ...event, prevented: false };
  await submitOnce(otherClick, save);
  assert.ok(otherClick.prevented);
  let unrelated = false;
  await submitOnce({ ...event, currentTarget: {} }, async () => { unrelated = true; });
  assert.ok(unrelated);
  await started.promise;
  const lostResponse = assert.rejects(first, /disconnected/);
  slow.reject(new Error('disconnected'));
  await lostResponse;
  assert.equal(actions.length, 1);
  await submitOnce(event, save);
  assert.equal(actions[0], actions[1]);
  await submitOnce(event, save);
  assert.notEqual(actions[1], actions[2]);
});

test('cross-field feedback focuses the control without replacing the input or leaving stale validity', () => {
  const calls = [];
  const control = {
    value: 'draft', isConnected: true,
    focus() { calls.push('focus'); },
    setCustomValidity(value) { calls.push(value); },
    reportValidity() { calls.push('report'); },
  };
  const form = { querySelector: () => control };
  reportFieldError(form, '[name=phone]', 'check phone');
  assert.deepEqual(calls, ['focus', 'check phone', 'report', '']);
  assert.equal(control.value, 'draft');
  control.isConnected = false;
  reportFieldError(form, '[name=phone]', 'stale');
  assert.equal(calls.length, 4);
});
