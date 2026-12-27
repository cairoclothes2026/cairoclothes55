// Generates a psql script for a brand new Supabase project. No sockets or credentials.
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const schema = new URL('../supabase/',import.meta.url);
const baseline = 'bootstrap/catalog_cache.sql';
const firstDirectory = 'migrations/20261227000200_catalog_scopes.sql';

export async function freshPlan(origin) {
  const match = /^https:\/\/([a-z0-9-]+)\.supabase\.co\/?$/.exec(origin);
  if (!match) throw Error('Expected a public Supabase HTTPS project origin without credentials or path.');
  const files = (await readdir(new URL('migrations/',schema)))
    .filter(name => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort().map(name => 'migrations/' + name);
  const at = files.indexOf(firstDirectory);
  if (at < 1) throw Error('Directory migration missing');
  files.splice(at,0,baseline);
  const steps = [{ file:'preflight', sql:`do $$ begin
    if to_regclass('public.products') is not null or to_regnamespace('catalog_cache') is not null
      or to_regclass('public.profiles') is not null or to_regclass('public.stores') is not null then
      raise exception 'Expected an empty project. Never replay the baseline on an existing catalog';
    end if;
  end $$;` }];
  for (const file of files) {
    const source = await readFile(new URL(file,schema),'utf8');
    // Historical migrations match one canonical host literally in SQL regexes.
    const sql = source.replaceAll('njngevsrmxecrpwfhzdx[.]supabase[.]co', match[1]+'[.]supabase[.]co');
    steps.push({file, sql});
  }
  steps.push({file:'postflight', sql:`begin;
    set local role anon;
    do $$ begin
      if coalesce(public.catalog_cache_revision(),'') !~ '^[a-f0-9]{32}$'
        or coalesce(public.cc_scope_revision('directory'),'') !~ '^[a-f0-9]{32}$' then
        raise exception 'Invalid anonymous catalog revisions';
      end if;
    end $$;
    rollback;`});
  return steps;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = await freshPlan(process.env.NEXT_PUBLIC_SUPABASE_URL);
  console.log('\\set ON_ERROR_STOP on');
  for (const {file,sql} of plan) console.log('-- ' + file + '\n' + sql);
}
