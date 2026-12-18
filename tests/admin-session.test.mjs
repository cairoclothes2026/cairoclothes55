import assert from 'node:assert/strict';
import test from 'node:test';
import { hasAdminSession } from '../lib/admin-session.ts';

test('an administrative operation requires an affirmative session check from the database', async () => {
  for (const [data, error, allowed] of [
    [true, null, true], [false, null, false], [null, null, false],
    ['true', null, false], [true, new Error('unavailable'), false],
  ]) {
    const db = { rpc: async (name) => {
      assert.equal(name, 'is_platform_admin');
      return { data, error };
    } };
    assert.equal(await hasAdminSession(db), allowed);
  }
});

test('a failed call cannot grant administrative access', async () => {
  await assert.rejects(hasAdminSession({ rpc: async () => { throw new Error('offline'); } }), /offline/);
});
