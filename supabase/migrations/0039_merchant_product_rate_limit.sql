-- Reserve an attempt before costly product processing on the merchant API.
-- The per-store attachment quota (0037) remains separate from this account limit.
begin;
set local lock_timeout = '3s';

create schema merchant_limits;
revoke all on schema merchant_limits from public, anon, authenticated, service_role;
grant usage on schema merchant_limits to authenticated;

-- One row per account, never an unbounded log of uploads, paths or IP addresses.
create table merchant_limits.product_writes (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  saves timestamptz[] not null default '{}' check (cardinality(saves) <= 60),
  uploads timestamptz[] not null default '{}' check (cardinality(uploads) <= 24)
);
alter table merchant_limits.product_writes enable row level security;
revoke all on merchant_limits.product_writes from public, anon, authenticated, service_role;

-- Return zero on success, or an integer Retry-After in seconds.
create function merchant_limits.reserve_write(p_store_id uuid, p_upload boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  recent merchant_limits.product_writes%rowtype;
  instant timestamptz;
  cutoff timestamptz;
  retry_at timestamptz;
begin
  if actor is null or p_upload is null or not exists (
    select 1 from public.store_members m
    join public.stores s on s.id = m.store_id
    where m.store_id = p_store_id and m.profile_id = actor
      and m.member_role in ('owner', 'manager') and s.status = 'active'
  ) then
    raise exception 'store_access_denied' using errcode = '42501';
  end if;

  insert into merchant_limits.product_writes(account_id) values (actor)
    on conflict (account_id) do nothing;
  select * into strict recent from merchant_limits.product_writes
    where account_id = actor for update;

  -- Read the clock after acquiring the per-user lock. Every store belonging
  -- to this actor shares the same rolling window, even on different Workers.
  instant := clock_timestamp();
  cutoff := instant - interval '60 seconds';
  recent.saves := array(select t from unnest(recent.saves) t where t > cutoff order by t);
  recent.uploads := array(select t from unnest(recent.uploads) t where t > cutoff order by t);
  if cardinality(recent.saves) >= 60 then
    retry_at := recent.saves[1] + interval '60 seconds';
  end if;
  if p_upload and cardinality(recent.uploads) >= 24 then
    retry_at := greatest(retry_at, recent.uploads[1] + interval '60 seconds');
  end if;
  if retry_at is not null then
    -- Refusals do not prolong a pause or charge the other operation.
    return greatest(1, least(60, ceil(extract(epoch from retry_at - instant))::integer));
  end if;

  update merchant_limits.product_writes
     set saves = array_append(recent.saves, instant),
         uploads = case when p_upload then array_append(recent.uploads, instant) else recent.uploads end
   where account_id = actor;
  return 0;
end;
$$;

create function public.reserve_merchant_product_write(p_store_id uuid, p_upload boolean)
returns integer language sql security invoker set search_path = '' as $$
  select merchant_limits.reserve_write(p_store_id, p_upload)
$$;

revoke all on function merchant_limits.reserve_write(uuid, boolean),
  public.reserve_merchant_product_write(uuid, boolean) from public, anon, service_role;
grant execute on function merchant_limits.reserve_write(uuid, boolean),
  public.reserve_merchant_product_write(uuid, boolean) to authenticated;
commit;
