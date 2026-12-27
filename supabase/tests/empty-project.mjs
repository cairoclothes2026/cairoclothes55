// Supabase prerequisites for isolated PGlite tests. No real accounts or objects.
export async function emptyProject(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema storage;
    create table auth.users (
      id uuid primary key, email text, phone text, created_at timestamptz default now(),
      raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
      last_sign_in_at timestamptz, deleted_at timestamptz, banned_until timestamptz
    );
    create table auth.sessions (id uuid primary key, user_id uuid, created_at timestamptz, not_after timestamptz);
    create table auth.identities (user_id uuid, provider text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('sample.actor', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('session_id',current_setting('sample.sid',true),'aal',current_setting('sample.aal',true))
    $$;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (bucket_id text,name text,owner_id text,created_at timestamptz default now(), primary key(bucket_id,name));
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select (string_to_array($1, '/'))[1:cardinality(string_to_array($1, '/'))-1]
    $$;
    grant usage on schema auth,storage to anon,authenticated;
    -- RLS must govern access to this synthetic table even with SQL grants.
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    alter table storage.objects enable row level security;
  `);
}
