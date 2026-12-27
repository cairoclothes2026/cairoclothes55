-- Review table rewrite and index-build duration on a staging copy before rollout.
-- Product terms depend solely on the product row. Store and area names are
-- projected separately so renames need no cross-table fanout or asynchronous job.
begin;
set local lock_timeout='3s';
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create function discovery_read.product_terms(ar text, en text, sizes text[], cat public.product_category,
    piece text, pattern text, fabric text, colors text[]) returns text
language sql immutable parallel safe security definer set search_path = '' as $$
  select discovery_read.search_text(
    ar||' '||en||' '||coalesce(array_to_string(sizes,' '),'')||' '||
    case cat when 'men' then 'men رجال' when 'women' then 'women نساء' else 'kids أطفال' end,
    array[piece,pattern,fabric]||colors)
$$;
revoke all on function discovery_read.product_terms(text,text,text[],public.product_category,text,text,text,text[])
  from public,anon;
grant execute on function discovery_read.product_terms(text,text,text[],public.product_category,text,text,text,text[])
  to authenticated,service_role;
alter table public.products add column cc_terms text generated always as
  (discovery_read.product_terms(name_ar,name_en,sizes,category,piece_type,pattern,fabric,colors)) stored;

do $$
declare ext_schema name;
begin
  select n.nspname into strict ext_schema from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid=e.extnamespace where e.extname='pg_trgm';
  execute format('create index product_terms_trgm on public.products using gin (cc_terms %I.gin_trgm_ops) where active',ext_schema);
end $$;

-- A cursor is the actual sort tuple, including a unique id and timestamp.
-- Ranking in the two promoted shops is computed only over matching rows.
create or replace function public.cc_discovery_page(p_filters jsonb default '{}', p_after jsonb default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  sort_by text := coalesce(p_filters->>'order','featured');
  cols int := greatest(1,least(5,coalesce((p_filters->>'columns')::int,5)));
  area text := nullif(p_filters->>'area','all');
  cat public.product_category := (p_filters->>'category')::public.product_category;
  budget numeric := (p_filters->>'maxPrice')::numeric;
  in_stock boolean := coalesce((p_filters->>'onlyAvailable')::boolean,false);
  fit text := discovery_read.size_key(p_filters->>'size');
  attr jsonb := coalesce(p_filters->'attributes','{}');
  keywords text := discovery_read.norm(p_filters->>'query');
  words text[] := regexp_split_to_array(keywords,'\s+');
  probe text;
  named_shops uuid[];
  shop_terms jsonb;
  nearby uuid[];
  picks uuid[];
  result jsonb;
begin
  if length(keywords)>500 or octet_length(attr::text)>2048 or length(fit)>64
      or sort_by not in ('featured','ascending','descending')
      or jsonb_typeof(p_filters)<>'object'
      or jsonb_array_length(p_filters->'ids')>3 then
    raise exception 'invalid_discovery_filters' using errcode='22023';
  end if;
  if p_filters ? 'nearby' then
    nearby := array(select jsonb_array_elements_text(p_filters->'nearby')::uuid);
    area := null;
  end if;
  if p_filters ? 'ids' then
    picks := array(select jsonb_array_elements_text(p_filters->'ids')::uuid);
  end if;

  -- Use a literal substring for a candidate prefilter; the exact multi-word
  -- check below retains Arabic normalization, short terms and word boundaries.
  if keywords <> '' then
    select '%' || replace(replace(replace(w,'!', '!!'), '%', '!%'), '_', '!_') || '%'
      into probe from unnest(words) w order by length(w) desc limit 1;
    with terms as materialized (
      select s.id, discovery_read.norm(concat_ws(' ',s.name_ar,s.name_en,a.name_ar,a.name_en)) as body
      from public.stores s left join public.areas a on a.id=s.area_id and a.active
      where s.status='active'
    )
    select coalesce(array_agg(id) filter (where body like probe escape '!'),'{}'), jsonb_object_agg(id,body)
      into named_shops,shop_terms from terms;
  end if;
  with shops as not materialized (
    select s.id, s.slug, s.name_ar, s.name_en, s.area_id, s.address_ar, s.address_en,
           s.description_ar,s.description_en,s.phone,s.whatsapp,s.location_url,s.latitude,s.longitude
    from public.stores s where s.status='active' and s.id not in
      ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103')
  ), listed as not materialized (
    select p.id,p.store_id,p.name_ar,p.name_en,p.category,p.piece_type,p.colors,p.pattern,p.fabric,
           p.price_egp,p.discount_percent,p.sizes,p.images,p.available,p.created_at,p.cc_terms,
           round(p.price_egp*(100-coalesce(p.discount_percent,0)))/100 sale
    from public.products p where p.active and p.id not in
      ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000202',
       '00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000204',
       '00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-000000000206')
  ), matched as (
    select p.id, p.store_id, p.created_at,
      case when sort_by='ascending' then p.sale when sort_by='descending' then -p.sale else 0 end amount,
      case when sort_by<>'featured' then 2 when p.category='kids' then 3
           when s.slug='star-trend-50a401bb' then 0 when s.slug='lotus-flower-0935b5e1' then 1 else 2 end lane
    from listed p join shops s on s.id=p.store_id
    where (area is null or s.area_id=area) and (cat is null or cat=p.category)
      and (picks is null or p.id=any(picks))
      and (nearby is null or p.store_id=any(nearby))
      and (not in_stock or p.available) and (budget is null or p.sale<=budget)
      and (fit='' or exists(select 1 from unnest(p.sizes) v where discovery_read.size_key(v)=fit))
      and (attr='{}' or discovery_read.matches_attributes(attr,p.name_en,p.piece_type,p.colors,p.pattern,p.fabric))
      and (keywords='' or ((p.cc_terms like probe escape '!' or p.store_id=any(named_shops))
           and discovery_read.contains_words(p.cc_terms||' '||coalesce(shop_terms->>s.id::text,''), words)))
  ), ranked as (
    select *, 0 bucket, (row_number() over(partition by lane order by created_at desc,id)-1)/cols band,
      -extract(epoch from created_at) stamp
    from matched where lane<2
    union all
    select *, lane bucket, 0::bigint band, -extract(epoch from created_at) stamp
    from matched where lane>=2
  ), page as materialized (
    select * from ranked where p_after is null or
      (bucket,band,lane,amount,stamp,id) >
      ((p_after->>0)::int,(p_after->>1)::bigint,(p_after->>2)::int,
       (p_after->>3)::numeric,(p_after->>4)::numeric,(p_after->>5)::uuid)
    order by bucket,band,lane,amount,stamp,id limit 21
  ), shown as materialized (
    select * from page order by bucket,band,lane,amount,stamp,id limit 20
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(p)-'sale'-'created_at'-'cc_terms' order by t.bucket,t.band,t.lane,t.amount,t.stamp,t.id)
        from shown t join listed p on p.id=t.id),'[]'),
    'stores',coalesce((select jsonb_agg(to_jsonb(s) order by s.name_en,s.id) from shops s
        where s.id in (select store_id from shown)),'[]'),
    -- The previous badge map read ascending IDs and kept the last per piece.
    -- Preserve that choice, ignore demo/invalid rows, never return coupon codes.
    'badges',coalesce((select jsonb_agg(to_jsonb(b) order by b.id) from (
       select distinct on (c.product_id) c.id,c.store_id,c.product_id,c.discount_percent
       from public.coupons c join shown t on t.id=c.product_id and t.store_id=c.store_id
       where c.active and c.id not in ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000302')
       order by c.product_id,c.id desc
    ) b),'[]'),
    'cursor',case when (select count(*) from page)>20 then
       (select jsonb_build_array(bucket,band,lane,amount::text,stamp::text,id)
        from shown order by bucket desc,band desc,lane desc,amount desc,stamp desc,id desc limit 1) end,
    'total',case when p_after is null or not coalesce((p_filters->>'skipTotal')::boolean,false)
                 then (select count(*) from matched) end
  ) into result;

  if p_after is null and coalesce((p_filters->>'metadata')::boolean,false) then
    result := result || jsonb_build_object(
      'areas',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name_ar',a.name_ar,'name_en',a.name_en) order by a.name_en,a.id),'[]')
         from public.areas a where a.active),
      'sizes',(select coalesce(jsonb_agg(distinct label order by label),'[]') from public.products p
         join public.stores s on s.id=p.store_id cross join lateral unnest(p.sizes) label
         where p.active and s.status='active' and label is not null and s.id not in
      ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103') and p.id not in
      ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000202',
       '00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000204',
       '00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-000000000206')),
      'categories',(select coalesce(jsonb_agg(distinct p.category),'[]') from public.products p
         join public.stores s on s.id=p.store_id where p.active and s.status='active' and s.id not in
      ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103') and p.id not in
      ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000202',
       '00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000204',
       '00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-000000000206')),
      'publishedAreas',(select coalesce(jsonb_agg(distinct s.area_id),'[]') from public.stores s
         where s.status='active' and s.id not in
      ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000103'))
    );
  end if;
  return result;
end $$;
revoke all on function public.cc_discovery_page(jsonb,jsonb) from public,authenticated;
grant execute on function public.cc_discovery_page(jsonb,jsonb) to anon;
commit;
