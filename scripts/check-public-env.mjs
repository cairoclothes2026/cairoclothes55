import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { privateAsset } from '../ops/silk-19/private-asset.js';
import { unsafe } from './check-staged.mjs';

// An unconfigured CI build is allowed. check-production requires all three.
const prefixes = ['NEXT_PUBLIC_', 'VITE_'];
export function checkPublicEnv(env = loadEnv('production', process.cwd(), prefixes)) {
  for (const [name, value] of Object.entries(env)) {
    if (!prefixes.some(prefix => name.startsWith(prefix))) continue;
    if (name === 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') {
      if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(value)) continue;
    } else if (name === 'NEXT_PUBLIC_SITE_URL' || name === 'NEXT_PUBLIC_SUPABASE_URL') {
      const url = URL.parse(value);
      if (url && (url.protocol === 'https:' ||
          (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) &&
          !url.username && !url.password && (url.origin === value || url.origin + '/' === value)) continue;
    }
    throw new Error('Unexpected public configuration. Review browser variables locally. Values suppressed.');
  }
  return env;
}

// Inspect the actual build directory, including local files Git may ignore.
export function checkPublicFiles(root = 'public', prefix = '') {
  for (const item of readdirSync(root, { withFileTypes: true })) {
    const name = prefix + '/' + item.name;
    const path = join(root, item.name);
    if (privateAsset(name) || (!item.isDirectory() && !item.isFile()) ||
        (item.isFile() && unsafe(name, readFileSync(path)))) {
      throw new Error('Unexpected public file. Review static assets locally. Values suppressed.');
    }
    if (item.isDirectory()) checkPublicFiles(path, name);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkPublicEnv();
  checkPublicFiles();
}
