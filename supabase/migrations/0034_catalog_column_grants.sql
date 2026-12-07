-- Permissions apply in addition to the existing store membership policies.
set local lock_timeout = '2s';

revoke update on public.products, public.coupons from authenticated;
grant update (
  name_ar, name_en, description_ar, description_en, category, price_egp,
  sizes, colors, images, available, availability_updated_at, active,
  discount_percent, piece_type, pattern, fabric
) on public.products to authenticated;
grant update (
  product_id, title_ar, title_en, description_ar, description_en, code,
  discount_percent, starts_at, expires_at, max_redemptions, active
) on public.coupons to authenticated;
