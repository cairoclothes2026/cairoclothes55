import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';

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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) checkPublicEnv();
