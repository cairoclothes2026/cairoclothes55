-- Run only on a local fixture database with mock auth and migration 0039.
-- Fixture ids end with 001 and 002 for merchants, 010 and 020 for their stores.
begin;
do $$
declare
  actor uuid := '00000000-0000-4000-8000-000000000001';
  colleague uuid := '00000000-0000-4000-8000-000000000002';
  first_shop uuid := '00000000-0000-4000-8000-000000000010';
  second_shop uuid := '00000000-0000-4000-8000-000000000020';
  wait_seconds integer;
  t timestamptz;
begin
  if has_function_privilege('anon','public.reserve_merchant_product_write(uuid,boolean)','EXECUTE')
     or has_table_privilege('authenticated','merchant_limits.product_writes','INSERT,UPDATE,DELETE,SELECT') then
    raise exception 'invalid grants';
  end if;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  set local role authenticated;
  begin
    perform public.reserve_merchant_product_write(gen_random_uuid(), true);
    raise exception 'unauthorised store accepted';
  exception when insufficient_privilege then null;
  end;
  for n in 1..24 loop
    if public.reserve_merchant_product_write(first_shop, true) <> 0 then
      raise exception 'upload refused early';
    end if;
  end loop;
  wait_seconds := public.reserve_merchant_product_write(second_shop, true);
  if wait_seconds not between 1 and 60 then raise exception 'expected upload throttle across stores'; end if;
  for n in 25..60 loop
    if public.reserve_merchant_product_write(first_shop, false) <> 0 then
      raise exception 'blocked upload should not spend a save slot';
    end if;
  end loop;
  if public.reserve_merchant_product_write(second_shop, false) not between 1 and 60 then
    raise exception 'expected edit throttle across stores';
  end if;
  perform set_config('request.jwt.claim.sub', colleague::text, true);
  if public.reserve_merchant_product_write(first_shop, true) <> 0 then raise exception 'wrong account throttled'; end if;
  reset role;

  -- Simulate a partially expired minute. Plain saves can resume before uploads.
  t := clock_timestamp();
  update merchant_limits.product_writes set
    saves = array_fill(t - interval '61 seconds', array[36]) || array_fill(t, array[24]),
    uploads = array_fill(t, array[24])
    where account_id = actor;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  if public.reserve_merchant_product_write(first_shop, false) <> 0
    or public.reserve_merchant_product_write(first_shop, true) not between 1 and 60 then
    raise exception 'unexpected sliding-window result';
  end if;
  update merchant_limits.product_writes set
    saves = array_fill(t - interval '61 seconds', array[25]),
    uploads = array_fill(t - interval '61 seconds', array[24])
    where account_id = actor;
  if public.reserve_merchant_product_write(first_shop, true) <> 0 then raise exception 'no recovery'; end if;
  if not exists (select 1 from merchant_limits.product_writes
      where account_id = actor and cardinality(saves) = 1 and cardinality(uploads) = 1) then
    raise exception 'expired attempts retained';
  end if;
end;
$$;
rollback;
