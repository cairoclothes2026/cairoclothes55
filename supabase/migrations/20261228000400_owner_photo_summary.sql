-- Counts only. Reconcile at read time, including hidden listings and secondary
-- gallery images. Unlinked files can still be in flight and must not be deleted.
begin;
set local lock_timeout = '3s';
create or replace function public.owner_photo_summary(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare summary jsonb;
begin
  if auth.uid() is null or not coalesce(public.feedback_account_active(), false)
     or not exists (
       select 1 from public.store_members m join public.stores s on s.id = m.store_id
       where m.store_id = p_store_id and m.profile_id = auth.uid() and m.member_role in ('owner','manager')
         and s.status = 'active' and s.admin_archived_at is null and not public.self_deletion_store_pending(s.id)
     ) then raise exception 'store_access_denied' using errcode = '42501'; end if;
  with refs as materialized (
    select distinct split_part(split_part(split_part(image.url, '/product-images/', 2), '?', 1), '#', 1) as name
    from public.products p cross join lateral unnest(p.images) as image(url)
    where p.store_id = p_store_id
  )
  select jsonb_build_object(
    'stored', count(*),
    'unlinked', count(*) filter (where r.name is null),
    'review', count(*) filter (where r.name is null and o.created_at < statement_timestamp() - interval '24 hours')
  ) into summary
  from storage.objects o left join refs r on r.name = o.name
  where o.bucket_id = 'product-images' and o.name like p_store_id::text || '/%';
  return summary;
end; $$;
revoke all on function public.owner_photo_summary(uuid) from public, anon, authenticated, service_role;
grant execute on function public.owner_photo_summary(uuid) to authenticated;
commit;
