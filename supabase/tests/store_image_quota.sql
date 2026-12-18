-- Local test only, with synthetic auth and storage schemas. Always rolls back.
begin;
do $$
declare
  area text := gen_random_uuid()::text;
  shop uuid := gen_random_uuid();
  other_shop uuid := gen_random_uuid();
  prefix text := 'https://njngevsrmxecrpwfhzdx.supabase.co/storage/v1/object/public/product-images/';
  gallery text[];
  first_product uuid;
begin
  insert into public.areas (id, name_ar, name_en) values (area, 'quota', 'quota');
  insert into public.stores (id, status, slug, name_ar, name_en, address_ar, address_en, area_id)
    select id, 'active', id::text, 'quota', 'quota', 'quota', 'quota', area
    from unnest(array[shop, other_shop]) as stores(id);
  insert into storage.objects (bucket_id, name)
    select 'product-images', shop::text || '/' || n || '.webp' from generate_series(1, 22) n;
  insert into storage.objects (bucket_id, name) values ('product-images', other_shop::text || '/1.webp');
  select array_agg(prefix || shop::text || '/' || n || '.webp' order by n)
    into gallery from generate_series(1, 22) n;

  -- 19 slots, including an inactive product and multi-image galleries.
  insert into public.products (store_id, name_ar, name_en, category, price_egp, images, active)
    select shop, 'test', 'test', 'men', 10, gallery[n:n+4], n <> 1
    from generate_series(1, 11, 5) n;
  insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
    values (shop, 'test', 'test', 'men', 10, gallery[16:19]) returning id into first_product;
  begin
    insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
      select shop, 'test', 'test', 'men', 10, gallery[n:n] from generate_series(20, 21) n;
    raise exception 'batch exceeded quota';
  exception when check_violation then
    if sqlerrm <> 'store_image_limit' then raise; end if;
  end;
  insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
    values (shop, 'test', 'test', 'men', 10, gallery[20:20]);
  update public.products set images = gallery[18:21], price_egp = 15 where id = first_product;
  begin
    update public.products set images = gallery[18:22] where id = first_product;
    raise exception 'update exceeded quota';
  exception when check_violation then
    if sqlerrm <> 'store_image_limit' then raise; end if;
  end;
  begin
    insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
      values (shop, 'test', 'test', 'men', 10, gallery[22:22]);
    raise exception 'insert exceeded quota';
  exception when check_violation then
    if sqlerrm <> 'store_image_limit' then raise; end if;
  end;
  insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
    values (other_shop, 'test', 'test', 'men', 10, array[prefix || other_shop::text || '/1.webp']);
  update public.products set images = gallery[16:18] where id = first_product;
  insert into public.products (store_id, name_ar, name_en, category, price_egp, images)
    values (shop, 'test', 'test', 'men', 10, gallery[22:22]);
  if (select sum(cardinality(images)) from public.products where store_id = shop) <> 20 then
    raise exception 'unexpected quota usage';
  end if;
end;
$$;
rollback;
