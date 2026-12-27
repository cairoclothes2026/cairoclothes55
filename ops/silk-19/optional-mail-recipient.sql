-- Optional, separate from migrations. Review and authorize before installation.
-- Never place an auth admin credential in the app or the queue.
begin;
set local lock_timeout = '3s';
create schema if not exists cc_notice;
revoke all on schema cc_notice from public, anon, authenticated, service_role;
grant usage on schema cc_notice to authenticated;

create or replace function cc_notice.verified_recipient(p_store_id uuid, p_status text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('event_id', event.id::text, 'email', owner.email)
    from public.stores store
    join auth.users owner on owner.id = store.owner_id
    join lateral (
      select a.id, a.action, a.actor_id, a.to_status, a.created_at
        from public.platform_audit_log a
        where a.store_id = store.id
        order by a.id desc limit 1
    ) event on true
    where public.is_platform_admin() and event.actor_id = auth.uid()
      and store.id = p_store_id and store.status::text = p_status
      and event.to_status = store.status and event.created_at >= now() - interval '5 minutes'
      and event.action = case p_status when 'active' then 'store_approved'
        when 'rejected' then 'store_rejected' when 'paused' then 'store_archived' end
      and owner.deleted_at is null and owner.email_confirmed_at is not null
      and owner.email is not null and (owner.banned_until is null or owner.banned_until <= now())
$$;
revoke all on function cc_notice.verified_recipient(uuid,text) from public, anon, authenticated, service_role;
grant execute on function cc_notice.verified_recipient(uuid,text) to authenticated;

create or replace function public.cc_verified_notice_recipient(p_store_id uuid, p_status text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select cc_notice.verified_recipient(p_store_id, p_status)
$$;
revoke all on function public.cc_verified_notice_recipient(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.cc_verified_notice_recipient(uuid,text) to authenticated;
commit;
