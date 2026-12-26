-- Additive. The previous Worker continues to use catalog_cache_revision().
-- The directory only needs a new version for changes to its public projection.
begin;
set local lock_timeout = '3s';
create schema if not exists catalog_cache;
create table catalog_cache.directory_epoch (
  singleton boolean primary key default true check(singleton),
  stamp uuid not null default gen_random_uuid()
);
insert into catalog_cache.directory_epoch default values;
alter table catalog_cache.directory_epoch enable row level security;
revoke all on catalog_cache.directory_epoch from public, anon, authenticated;
grant usage on schema catalog_cache to anon;
grant select(stamp) on catalog_cache.directory_epoch to anon;
create policy read_directory_epoch on catalog_cache.directory_epoch for select to anon using (true);

create function catalog_cache.bump_directory_epoch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'products' and tg_op = 'UPDATE' then
    if (old.id,old.store_id,old.active,old.images,old.category,old.created_at)
       is not distinct from (new.id,new.store_id,new.active,new.images,new.category,new.created_at)
       or (not old.active and not new.active) then return null; end if;
  end if;
  update catalog_cache.directory_epoch set stamp = pg_catalog.gen_random_uuid() where singleton;
  return null;
end
$$;
revoke all on function catalog_cache.bump_directory_epoch() from public, anon, authenticated;
create trigger directory_product_edit after update on public.products
  for each row execute function catalog_cache.bump_directory_epoch();
create trigger directory_stock after insert or delete or truncate on public.products
  for each statement execute function catalog_cache.bump_directory_epoch();
create trigger directory_shops after insert or delete or update or truncate on public.stores
  for each statement execute function catalog_cache.bump_directory_epoch();
create trigger directory_areas after insert or delete or update or truncate on public.areas
  for each statement execute function catalog_cache.bump_directory_epoch();
create trigger directory_deletions after insert or delete or update or truncate on public.account_self_deletion_jobs
  for each statement execute function catalog_cache.bump_directory_epoch();

-- Re-evaluate visibility under anonymous RLS. A missing/hidden record returns
-- null, so no cached copy can be reused. Include time-sensitive coupon changes.
create function public.cc_scope_revision(p_scope text) returns text
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_scope is null or length(p_scope) > 160 then return null; end if;
  if p_scope='directory' then
    return (select md5('directory:' || stamp::text) from catalog_cache.directory_epoch);
  elsif p_scope='catalog:areas' then
    return (select md5(jsonb_agg(jsonb_build_array(a.id,a.name_ar,a.name_en) order by a.id)::text)
            from public.areas a where a.active);
  elsif p_scope ~ '^product:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return (
      select md5(jsonb_build_array(p.id,p.updated_at,s.id,s.updated_at,a.id,a.name_ar,a.name_en)::text)
      from public.products p join public.stores s on s.id=p.store_id and s.status='active'
      left join public.areas a on a.id=s.area_id and a.active
      where p.id=substr(p_scope,9)::uuid and p.active
    );
  elsif left(p_scope,6)='store:' then
    return (
      select md5(jsonb_build_array(s.id,s.updated_at,a.id,a.name_ar,a.name_en,
        (select jsonb_agg(jsonb_build_array(p.id,p.updated_at) order by p.id)
           from public.products p where p.store_id=s.id and p.active),
        (select jsonb_agg(jsonb_build_array(c.id,c.product_id,c.title_ar,c.title_en,c.code,
             c.description_ar,c.description_en,c.discount_percent) order by c.id)
           from public.coupons c where c.store_id=s.id and c.active))::text)
      from public.stores s left join public.areas a on a.id=s.area_id and a.active
      where s.slug=substr(p_scope,7) and s.status='active'
    );
  end if;
  return null;
end
$$;
revoke all on function public.cc_scope_revision(text) from public,anon,authenticated;
grant execute on function public.cc_scope_revision(text) to anon;
commit;
