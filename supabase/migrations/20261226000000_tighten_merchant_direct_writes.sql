-- Merchants keep creating and editing products, but can no longer choose
-- server-owned timestamps (created_at decides the "latest arrivals" order).
-- Coupons have no merchant screen yet, so direct creation and edits are closed.
-- Store name and description are fixed once submitted. Admin database functions
-- and the SQL editor can still correct them.
begin;
set local lock_timeout = '3s';

revoke insert on public.products from authenticated;
grant insert (
  store_id, name_ar, name_en, description_ar, description_en, category,
  price_egp, discount_percent, sizes, colors, images, available, active,
  piece_type, pattern, fabric
) on public.products to authenticated;

revoke insert, update on public.coupons from authenticated;

revoke update (name_ar, name_en, description_ar, description_en)
  on public.stores from authenticated;
commit;
