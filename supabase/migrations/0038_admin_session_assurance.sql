-- Keep the existing account, role and session checks from 0033.
-- A signed second-factor session is required only for administrative powers.
-- An administrator can still read their own profile and verify the authenticator.
begin;
set local lock_timeout = '3s';
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal', '') = 'aal2' and exists(select 1 from public.profiles p join auth.users u on u.id=p.id
 join auth.sessions s on s.user_id=u.id and s.id=nullif(auth.jwt()->>'session_id','')::uuid
 where p.id=auth.uid() and p.role='admin' and u.deleted_at is null
 and (s.not_after is null or s.not_after>now()) and (u.banned_until is null or u.banned_until<=now()))
$$;
commit;
