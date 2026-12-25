-- Anonymous, RLS-filtered sitemap projection. All dates come from the server-side
-- updated_at triggers. Availability is content, not a publication filter.
begin;
set local lock_timeout = '3s';
create function public.catalog_sitemap(p_kind text, p_page integer default 1)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $sitemap$
declare
  page_size constant integer := 1000;
begin
  if p_kind is null or p_kind not in ('index','products','stores','locations')
     or p_page is null or p_page not between 1 and 50000
     or (p_kind='index' and p_page<>1)
  then raise exception 'invalid_sitemap_part' using errcode='22023'; end if;
  return (
    with shops as not materialized (
      select id,slug,area_id,updated_at
      from public.stores
      where status='active' and slug not in ('','.','..')
        and id not in ('00000000-0000-0000-0000-000000000101',
                       '00000000-0000-0000-0000-000000000102',
                       '00000000-0000-0000-0000-000000000103')
    ), stock as not materialized (
      select p.id,p.store_id,p.category,p.updated_at
      from public.products p
      where p.active and p.id not in (
        '00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000202',
        '00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000204',
        '00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-000000000206')
    ), areas as not materialized (
      select a.id from public.areas a
      where a.active and a.id not in ('','.','..') and exists (
        select 1 from shops s where s.area_id=a.id)
    )
    select case p_kind
      when 'index' then (
        with counts as (
          select p.category,count(*) as quantity,max(p.updated_at) as changed
          from stock p join shops s on s.id=p.store_id group by p.category
        )
        select jsonb_build_object(
          'pageSize',page_size,
          'products',coalesce((select sum(quantity) from counts),0),
          'categories',coalesce((select jsonb_object_agg(category,changed) from counts),'{}'::jsonb),
          'stores',(select count(*) from shops),
          'locations',(select count(*) from areas),
          'latest',greatest((select max(changed) from counts),(select max(updated_at) from shops))
        )
      )
      when 'products' then (
        select coalesce(jsonb_agg(r order by r.id),'[]'::jsonb)
        from (
          select p.id,p.updated_at as changed from stock p
          join shops s on s.id=p.store_id order by p.id
          limit page_size offset (p_page-1)*page_size
        ) r
      )
      when 'stores' then (
        select coalesce(jsonb_agg(jsonb_build_object('id',s.slug,
          'changed',greatest(s.updated_at,(select max(p.updated_at) from stock p where p.store_id=s.id)))
          order by s.id),'[]'::jsonb)
        from (select id,slug,updated_at from shops order by id
              limit page_size offset (p_page-1)*page_size) s
      )
      when 'locations' then (
        select coalesce(jsonb_agg(r order by r.id),'[]'::jsonb)
        from (
          select a.id,greatest(max(s.updated_at),max(p.updated_at)) as changed
          from (select id from areas order by id limit page_size offset (p_page-1)*page_size) a
          join shops s on s.area_id=a.id
          left join stock p on p.store_id=s.id group by a.id
        ) r
      )
    end
  );
end;
$sitemap$;
revoke all on function public.catalog_sitemap(text,integer) from public, authenticated, service_role;
grant execute on function public.catalog_sitemap(text,integer) to anon;
commit;
