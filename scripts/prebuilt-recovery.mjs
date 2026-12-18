// Temporary recovery for cf 1.0.0-beta.27, which forces strict mode after API uploads.
// Convert the existing Vinext production output without rebuilding or changing routes.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readBuildOutput } from '@cloudflare/build-output-utils';

const { workers, rootConfig } = await readBuildOutput(process.cwd());
const entries = workers instanceof Map ? [...workers.values()] : Object.values(workers);
assert.equal(entries.length, 1);
assert.equal(rootConfig.buildContext.isPreview, false);
assert.equal(rootConfig.buildContext.mode, 'production');
const [{ config, bundleDir, assetsDir }] = entries;
assert.equal(config.name, 'cairo-clothes-web');
assert.deepEqual(config.env, { ASSETS: { type: 'assets' } });
assert.equal(config.manifest.mainModule, 'index.js');
const modules = Object.entries(config.manifest.modules);
assert(modules.every(([, m]) => m.type === 'esm' || m.type === 'sourcemap'));
const scripts = modules.filter(([, m]) => m.type === 'esm').map(([name]) => name);
assert(scripts.includes('index.js'));
const files = readdirSync(bundleDir, { recursive: true })
  .filter(name => name.endsWith('.js')).map(name => name.replaceAll('\\', '/'));
assert.deepEqual(files.sort(), scripts.sort());

const { htmlHandling, notFoundHandling, runWorkerFirst } = config.assets;
process.stdout.write(JSON.stringify({
  name: config.name,
  main: join(bundleDir, config.manifest.mainModule),
  base_dir: bundleDir,
  compatibility_date: config.compatibilityDate,
  compatibility_flags: config.compatibilityFlags,
  no_bundle: true,
  find_additional_modules: true,
  rules: [{ type: 'ESModule', globs: ['**/*.js'], fallthrough: false }],
  assets: {
    binding: 'ASSETS',
    directory: assetsDir,
    html_handling: htmlHandling,
    not_found_handling: notFoundHandling,
    run_worker_first: runWorkerFirst,
  },
}));
