import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPublicEnv, checkPublicFiles } from '../scripts/check-public-env.mjs';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unsafe } from '../scripts/check-staged.mjs';

test('public tree excludes private artifacts including ignored local files and reports no values', t => {
  checkPublicFiles();
  const folder = mkdtempSync(join(tmpdir(), 'cc-public-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, 'assets'));
  for (const name of ['.dev.vars', 'copy.sql.gz', 'index.js.map', 'local.key', 'public.js']) {
    const path = join(folder, 'assets', name);
    writeFileSync(path, name === 'public.js' ? 'sb_secret_' + 'fixture'.repeat(5) : 'fixture');
    assert.throws(() => checkPublicFiles(folder), error =>
      error.message.includes('Values suppressed') && !error.message.includes(name) && !error.message.includes('fixture'));
    rmSync(path);
  }
});

test('browser config accepts only the site and catalog origins and a publishable key', () => {
  const input = {
    NEXT_PUBLIC_SITE_URL: 'https://example.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    SERVER_CONFIGURATION: 'server-only',
  };
  assert.equal(checkPublicEnv(input), input);
  assert.deepEqual(checkPublicEnv({}), {});
  for (const config of [
    { VITE_TOKEN: 'private-fixture' },
    { NEXT_PUBLIC_UNEXPECTED: 'private-fixture' },
    { NEXT_PUBLIC_SITE_URL: 'https://private-fixture@example.test' },
    { NEXT_PUBLIC_SUPABASE_URL: 'https://example.test/?token=private-fixture' },
    { NEXT_PUBLIC_SITE_URL: 'http://example.test' },
    { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'private-fixture' },
  ]) {
    assert.throws(() => checkPublicEnv({ ...input, ...config }), error =>
      error.message.includes('Values suppressed') && !error.message.includes('private-fixture'));
  }
});

test('the commit and browser checks reject signing stores and private tokens', () => {
  for (const name of ['upload.jks','keys/old.keystore','local/certificate.pfx','local/.env']) {
    assert.equal(unsafe(name,Buffer.from([0, 1])),true);
  }
  for (const prefix of ['sk-', 'sb_secret_', 'github_pat_', 're_']) {
    assert.equal(unsafe('app.js',Buffer.from(prefix + 'fixture'.repeat(5))),true);
  }
  assert.equal(unsafe('app.js',Buffer.from('sb_publishable_fixture')),false);
});
