-- Only public active stores, under the same anonymous RLS as the pin lookup.
-- No coordinates or location identifiers from the visitor are RPC arguments.
begin;
set local lock_timeout = '3s';
create function public.cc_pin_bounds() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(b order by b.area_id),'[]'::jsonb) from (
    select area_id, min(latitude) south, max(latitude) north,
      min(longitude) west, max(longitude) east,
      bool_or((latitude is null or longitude is null) and location_url is not null) needs_link
    from public.stores
    where status = 'active' group by area_id
  ) b
$$;
revoke all on function public.cc_pin_bounds() from public, authenticated, service_role;
grant execute on function public.cc_pin_bounds() to anon;
commit;
