-- Read-only, anonymous projection for public category, directory and area pages.
-- Caller RLS stays in force, including scheduled account deletions.
begin;
set local lock_timeout = '3s';

-- Same grouping as discovery-filter.sizeKey, including Arabic digits and XXL.
create function public.catalog_page_size_key(label text) returns text
language sql immutable strict parallel safe security invoker set search_path = ''
as $$
  with normalized as (
    select btrim(regexp_replace(translate(lower(label),
      '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹أإآةىـ','01234567890123456789اااهي'),'[ً-ْ]','','g')) k
  ), parsed as (
    select k, substring(k from '^([0-9]+|x+)[[:space:]]*xl[+]?$') prefix from normalized
  ), counted as (
    select k, case when left(prefix,1) = 'x' then length(prefix) + 1
                   when length(ltrim(prefix, '0')) > 1 then 5
                   else nullif(ltrim(prefix,'0'),'')::integer end n from parsed
  )
  select case when n>4 then '5XL+' when n>1 then n::text||'xl' else k end from counted
$$;
revoke all on function public.catalog_page_size_key(text) from public, authenticated, service_role;
grant execute on function public.catalog_page_size_key(text) to anon;

create function public.catalog_page(
  p_kind text, p_category public.product_category default null,
  p_area text default null, p_size text default null, p_max numeric default null,
  p_available boolean default false, p_page integer default 1, p_store_page integer default 1
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if p_kind is null or p_kind not in ('category','directory','location')
     or (p_kind='category' and p_category is null)
     or (p_kind='location' and (p_area is null or p_category is not null))
     or (p_kind='directory' and p_area is not null)
     or (p_kind<>'category' and (p_size is not null or p_available or p_max is not null))
     or p_available is null or p_page is null or p_page not between 1 and 99999999
     or p_store_page is null or p_store_page not between 1 and 99999999
     or length(p_area)>100 or length(p_size)>64 or p_max not between 0 and 99999999.99
  then raise exception 'invalid_catalog_page' using errcode='22023'; end if;

  return (
    with shops as not materialized (
      select s.id,s.slug,s.name_ar,s.name_en,s.description_ar,s.description_en,s.area_id,
             s.address_ar,s.address_en,s.whatsapp,s.phone
      from public.stores s
      where s.status='active' and (p_kind<>'location' or s.area_id=p_area)
        and s.id not in ('00000000-0000-0000-0000-000000000101',
                         '00000000-0000-0000-0000-000000000102',
                         '00000000-0000-0000-0000-000000000103')
    ), stock as not materialized (
      select p.id,p.store_id,p.created_at,p.category,p.price_egp,p.discount_percent,
             p.available,p.sizes,p.name_ar,p.name_en,p.images[1] as image
      from public.products p
      where p.active and (p_category is null or p.category=p_category)
        and p.id not in ('00000000-0000-0000-0000-000000000201',
                         '00000000-0000-0000-0000-000000000202',
                         '00000000-0000-0000-0000-000000000203',
                         '00000000-0000-0000-0000-000000000204',
                         '00000000-0000-0000-0000-000000000205',
                         '00000000-0000-0000-0000-000000000206')
    ), pool as materialized (
      -- Narrow keys and facets only. Read names and image URLs after LIMIT.
      select t.id,t.store_id,t.created_at,s.area_id,t.available,t.price_egp,t.discount_percent,t.sizes
      from stock t join shops s on s.id=t.store_id where p_kind<>'directory'
    ), matching as materialized (
      select t.id,t.store_id,t.area_id,t.created_at from pool t
      where (p_area is null or t.area_id=p_area)
        and (not p_available or t.available)
        and (p_max is null or round(t.price_egp*(100-t.discount_percent)/100,2)<=p_max)
        and (p_size is null or exists (
          select 1 from unnest(t.sizes) as x(label) where public.catalog_page_size_key(x.label)=p_size
        ))
    ), pieces as materialized (
      select * from matching order by created_at desc,id
      limit case when p_kind='location' then 12 else 24 end
      offset (p_page-1)::bigint * case when p_kind='location' then 12 else 24 end
    ), store_keys as materialized (
      select s.id,s.name_en from shops s
      where (p_kind='category' and s.id in (select store_id from pieces))
         or (p_kind<>'category' and (p_category is null or exists (
           select 1 from stock t where t.store_id=s.id
         )))
    ), store_page as (
      select id from store_keys order by name_en,id limit 24 offset
        case when p_kind='category' then 0 else (p_store_page-1)::bigint * 24 end
    ), districts as (
      select a.id,a.name_ar as ar,a.name_en as en
      from public.areas a where a.active and (
          (p_kind='location' and a.id=p_area)
       or (p_kind='category' and a.id in (select area_id from pool))
       or (p_kind='directory' and a.id in (select s.area_id from store_page k join shops s on k.id=s.id)))
    )
    select jsonb_build_object(
      'source','database',
      'totalStores',(select count(*) from store_keys),
      'totalProducts',(select count(*) from matching),
      'categoryTotal',(select count(*) from pool),
      'areas',coalesce((select jsonb_agg(d order by d.en,d.id) from districts d),'[]'::jsonb),
      'sizes',coalesce((select jsonb_agg(distinct x.label order by x.label)
        from pool t cross join lateral unnest(t.sizes) x(label)
        where p_kind='category' and x.label is not null),'[]'::jsonb),
      'products',coalesce((select jsonb_agg(jsonb_build_object(
        'id',p.id,'ar',p.name_ar,'en',p.name_en,'areaId',k.area_id,'storeId',p.store_id,
        'category',p.category,'price',p.price_egp,'discountPercent',p.discount_percent,
        'image',coalesce(p.image,''),'available',p.available,'sizes',p.sizes,'color','#ECE8DF'
      ) order by k.created_at desc,k.id) from pieces k join stock p on p.id=k.id),'[]'::jsonb),
      'stores',coalesce((select jsonb_agg(jsonb_build_object(
        'id',s.id,'ar',s.name_ar,'en',s.name_en,'areaId',s.area_id,'slug',s.slug,
        'addressAr',s.address_ar,'addressEn',s.address_en,'descriptionAr',coalesce(s.description_ar,''),
        'descriptionEn',coalesce(s.description_en,''),'products',i.quantity,
        'coverId',c.id,'image',coalesce(c.image,'/images/store-placeholder.svg')
      ) || case when p_kind='category' then jsonb_build_object('phone',s.phone,'whatsapp',s.whatsapp)
                else '{}'::jsonb end order by s.name_en,s.id)
      from store_page k join shops s on s.id=k.id
      cross join lateral (select count(*) quantity from stock p where p.store_id=s.id) i
      left join lateral (
        select p.id,p.image from stock p where p.store_id=s.id and nullif(p.image,'') is not null
        order by p.created_at desc,p.id limit 1
      ) c on true),'[]'::jsonb)
    )
  );
end
$$;
revoke all on function public.catalog_page(text,public.product_category,text,text,numeric,boolean,integer,integer)
  from public, authenticated, service_role;
grant execute on function public.catalog_page(text,public.product_category,text,text,numeric,boolean,integer,integer)
  to anon;
commit;
