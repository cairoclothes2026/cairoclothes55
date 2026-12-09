-- Local/dev regression test. All data in this transaction is synthetic.
begin;
do $$
declare
  store_a uuid := gen_random_uuid();
  store_b uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  offer uuid := gen_random_uuid();
  area text := gen_random_uuid()::text;
  photo text := store_a::text || '/test.webp';
  failed_constraint text;
begin
  insert into public.areas (id, name_ar, name_en) values (area, 'test', 'test');
  insert into public.stores (id, status, slug, name_ar, name_en, address_ar, address_en, area_id)
    select id, 'active', id::text, 'test', 'test', 'test', 'test', area
    from unnest(array[store_a, store_b]) as stores(id);
  insert into storage.objects (bucket_id, name) values ('product-images', photo);
  insert into public.products (id, store_id, name_ar, name_en, category, price_egp, images)
    values (item, store_a, 'test', 'test', 'men', 20,
      array['https://njngevsrmxecrpwfhzdx.supabase.co/storage/v1/object/public/product-images/' || photo]);

  insert into public.coupons (id, store_id, product_id, title_ar, title_en, code, discount_percent)
    values (offer, store_a, item, 'test', 'test', offer::text, 10);
  insert into public.coupons (store_id, product_id, title_ar, title_en, code, discount_percent)
    values (store_b, null, 'test', 'test', gen_random_uuid()::text, 10);

  begin
    update public.coupons set store_id = store_b where id = offer;
    raise exception 'Cross-store coupon was accepted';
  exception when foreign_key_violation then
    get stacked diagnostics failed_constraint = constraint_name;
    if failed_constraint <> 'coupons_store_product_fkey' then raise; end if;
  end;

  delete from public.products where id = item;
  if not exists (select from public.coupons where id = offer and store_id = store_a and product_id is null) then
    raise exception 'Deleting a product must preserve the previous store-wide coupon behavior';
  end if;
end $$;
rollback;
