-- PostgreSQL 15+ supports clearing only product_id when the product is deleted.
begin;
set local lock_timeout = '3s';

alter table public.products
  add constraint products_store_id_id_key unique (store_id, id);

alter table public.coupons
  drop constraint coupons_product_id_fkey,
  add constraint coupons_store_product_fkey
    foreign key (store_id, product_id) references public.products (store_id, id)
    on delete set null (product_id);
commit;
