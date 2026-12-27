-- Snapshot for clean installations only. Production already has this revision source.
begin;
create schema catalog_cache;
revoke all on schema catalog_cache from public, anon, authenticated;
create table catalog_cache.revision(
  singleton boolean primary key default true check(singleton),
  stamp uuid not null default gen_random_uuid()
);
insert into catalog_cache.revision default values;
alter table catalog_cache.revision enable row level security;
revoke all on table catalog_cache.revision from public, anon, authenticated;
grant usage on schema catalog_cache to anon;
grant select(stamp) on catalog_cache.revision to anon;
create policy revision_read on catalog_cache.revision for select to anon using (true);

CREATE OR REPLACE FUNCTION catalog_cache.invalidate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op <> 'TRUNCATE' then
    if tg_table_name = 'account_self_deletion_jobs' then
      -- A pending store deletion hides its products immediately under RLS.
      -- Unrelated shopper-only deletion jobs must not rotate the public key.
      if coalesce(cardinality(old.store_ids), 0) = 0 and coalesce(cardinality(new.store_ids), 0) = 0 then
        return null;
      end if;
    elsif tg_table_name = 'stores' then
      if old.status is distinct from 'active' and new.status is distinct from 'active' then
        return null;
      end if;
    elsif old.active is not true and new.active is not true then
      return null;
    end if;
  end if;
  update catalog_cache.revision set stamp = pg_catalog.gen_random_uuid() where singleton;
  return null;
end;
$function$;
revoke all on function catalog_cache.invalidate() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.catalog_cache_revision()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select pg_catalog.md5(r.stamp::text || ':' || coalesce((
    select pg_catalog.string_agg(c.id::text, ',' order by c.id)
    from public.coupons c
    where c.active and (c.starts_at is not null or c.expires_at is not null)
  ), ''))
  from catalog_cache.revision r;
$function$;
revoke all on function public.catalog_cache_revision() from public, anon, authenticated;
grant execute on function public.catalog_cache_revision() to anon;

CREATE TRIGGER catalog_row_change AFTER INSERT OR DELETE OR UPDATE ON public.areas FOR EACH ROW EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_row_change AFTER INSERT OR DELETE OR UPDATE ON public.stores FOR EACH ROW EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_row_change AFTER INSERT OR DELETE OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_row_change AFTER INSERT OR DELETE OR UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_row_change AFTER INSERT OR DELETE OR UPDATE ON public.account_self_deletion_jobs FOR EACH ROW EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_truncate AFTER TRUNCATE ON public.products FOR EACH STATEMENT EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_truncate AFTER TRUNCATE ON public.stores FOR EACH STATEMENT EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_truncate AFTER TRUNCATE ON public.areas FOR EACH STATEMENT EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_truncate AFTER TRUNCATE ON public.coupons FOR EACH STATEMENT EXECUTE FUNCTION catalog_cache.invalidate();
CREATE TRIGGER catalog_truncate AFTER TRUNCATE ON public.account_self_deletion_jobs FOR EACH STATEMENT EXECUTE FUNCTION catalog_cache.invalidate();
commit;
