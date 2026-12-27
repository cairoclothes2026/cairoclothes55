-- Keep the existing suffix match, including legacy hosts, URL params and
-- gallery entries. A nested marker may identify more than one protected name.
begin;
set local lock_timeout = '3s';
create function merchant_limits.image_names(urls text[]) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  with recursive suffixes(link) as (
    select split_part(split_part(u, '?', 1), '#', 1) from unnest(urls) u
    union all
    select substr(link,strpos(link,'/product-images/') + length('/product-images/') - 1)
    from suffixes where strpos(link,'/product-images/') > 0
  )
  select array(select substr(link,strpos(link,'/product-images/') + length('/product-images/'))
    from suffixes where strpos(link,'/product-images/') > 0)
$$;
revoke all on function merchant_limits.image_names(text[]) from public,anon;
-- Expression index maintenance must work under the merchant's role. The
-- immutable helper only parses its argument and has no table access.
grant execute on function merchant_limits.image_names(text[]) to authenticated,service_role;
create index product_image_names_gin on public.products using gin (merchant_limits.image_names(images));
create or replace function public.self_deletion_image_unused(p_name text, p_store_ids uuid[])
returns boolean language sql stable security invoker set search_path = '' as $$
  select not exists (
    select 1 from public.products p
    where merchant_limits.image_names(p.images) @> array[p_name]
      and not (p.store_id = any(p_store_ids))
  )
$$;
revoke all on function public.self_deletion_image_unused(text,uuid[]) from public,anon,authenticated;
commit;
