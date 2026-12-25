import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const location = name => new URL(name, root);
const read = name => readFileSync(location(name), 'utf8');
const ops = 'ops/silk-19/';

test('historical bundle adapters stay out of current build and release entries', () => {
  const historical = [
    'base', 'browse', 'directory', 'hero', 'interface', 'motion', 'outbound',
    'perf', 'sale', 'site-icon', 'step-direction', 'strip', 'toolbar',
  ].map(name => 'adapt-' + name + '.mjs').concat('prepare-browse.mjs', 'prepare-directory.mjs');

  for (const name of historical) {
    assert.equal(existsSync(location(ops + 'archive/' + name)), true, name);
    assert.equal(existsSync(location(ops + name)), false, name);
  }
  assert.ok(read(ops + 'archive/prepare-browse.mjs').includes("from './adapt-browse.mjs'"));
  const entries = readdirSync(location(ops))
    .filter(name => /\.m?js$/.test(name) && !/^(?:test(?:-|\.)|silk-assets\.js$)/.test(name))
    .map(name => ops + name);
  for (const file of [...entries, 'package.json', 'cloudflare.config.ts', '.github/workflows/validate.yml']) {
    assert.doesNotMatch(read(file), /(?:\barchive\/|\badapt-[a-z-]+\.mjs|\bprepare-(?:browse|directory)\.mjs)/, file);
  }
});

test('the release guide describes the clean source package and its separate activation', () => {
  assert.match(read(ops + 'README.md'), /\(\.\/manual-release\.md\)/);
  const guide = read(ops + 'manual-release.md');
  for (const step of ['npm run build:vinext', 'test-clean-build.mjs', 'prepare-source.mjs',
    '/cc19/static/', 'sha=<full-main-commit> base=<active-version-id>', 'promote.mjs', 'PHOTO_ALERTS']) {
    assert.ok(guide.includes(step), step);
  }
});
