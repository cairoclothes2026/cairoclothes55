-- Count gallery slots on all listings, including inactive ones. Unlinked objects
-- are not listings and are not removed by this migration.
begin;
set local lock_timeout = '3s';

create function public.enforce_store_image_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A store already above 20 may still edit or reduce its existing gallery.
  if tg_op = 'UPDATE' and new.store_id = old.store_id
     and cardinality(new.images) <= cardinality(old.images) then
    return new;
  end if;

  -- As in 0033, serialize growers per store. At PostgREST's READ COMMITTED
  -- isolation the separate count sees the preceding writer after the wait.
  -- A fixed snapshot cannot guarantee that, so fail closed in that mode.
  if current_setting('transaction_isolation') = 'repeatable read' then
    raise exception 'store_image_quota_requires_fresh_snapshot' using errcode = '40001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text, 37));
  if (select sum(cardinality(p.images)) from public.products p
      where p.store_id = new.store_id) > 20 then
    raise exception 'store_image_limit' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_store_image_quota() from public, anon, authenticated, service_role;

-- AFTER sees all rows in a multi-row insert and any image changes from earlier triggers.
create trigger enforce_store_image_quota
after insert or update of images, store_id on public.products
for each row execute function public.enforce_store_image_quota();
commit;
