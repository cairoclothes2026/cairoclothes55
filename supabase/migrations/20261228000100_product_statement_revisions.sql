-- Prerequisites: the initial public cache and the 20261227000200 directory epoch.
-- Statement triggers run after per-store attachment locks. All changed rows in
-- one statement share one global bump, followed by at most one directory bump.
begin;
set local lock_timeout = '3s';
do $$ begin
  if to_regprocedure('public.catalog_cache_revision()') is null
     or to_regclass('catalog_cache.revision') is null then
    raise exception 'missing catalog baseline; review installation before migration';
  end if;
end $$;

create function catalog_cache.product_statement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  directory_dirty boolean := true;
begin
  if tg_op = 'INSERT' then
    if not exists(select 1 from added where active) then return null; end if;
  elsif tg_op = 'DELETE' then
    if not exists(select 1 from removed where active) then return null; end if;
  elsif tg_op = 'UPDATE' then
    if not exists(select 1 from added where active)
       and not exists(select 1 from removed where active) then return null; end if;
    -- Include both sides. Product withdrawal and active-ID changes invalidate
    -- even when the new row is hidden or no corresponding row can be joined.
    directory_dirty := exists(
      select 1 from removed o full join added n using(id)
      where (o.active or n.active)
        and (o.id,o.store_id,o.active,o.images,o.category,o.created_at)
            is distinct from (n.id,n.store_id,n.active,n.images,n.category,n.created_at)
    );
  end if;
  update catalog_cache.revision set stamp=pg_catalog.gen_random_uuid() where singleton;
  if directory_dirty then
    update catalog_cache.directory_epoch set stamp=pg_catalog.gen_random_uuid() where singleton;
  end if;
  return null;
end $$;
revoke all on function catalog_cache.product_statement() from public,anon,authenticated,service_role;

drop trigger catalog_row_change on public.products;
drop trigger catalog_truncate on public.products;
drop trigger directory_product_edit on public.products;
drop trigger directory_stock on public.products;
create trigger product_revision_add after insert on public.products
  referencing new table as added for each statement execute function catalog_cache.product_statement();
create trigger product_revision_edit after update on public.products
  referencing old table as removed new table as added for each statement execute function catalog_cache.product_statement();
create trigger product_revision_remove after delete on public.products
  referencing old table as removed for each statement execute function catalog_cache.product_statement();
create trigger product_revision_truncate after truncate on public.products
  for each statement execute function catalog_cache.product_statement();
commit;
