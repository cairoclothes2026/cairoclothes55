-- Read-only regression checks. Run after the catalog column-grant migration.
do $$
declare
  tbl text;
  col text;
begin
  foreach tbl in array array['products', 'coupons'] loop
    foreach col in array array['id', 'store_id', 'created_at'] loop
      if has_column_privilege('authenticated', 'public.' || tbl, col, 'UPDATE') then
        raise exception 'Unexpected authenticated UPDATE on %.%', tbl, col;
      end if;
    end loop;
    if not has_table_privilege('authenticated', 'public.' || tbl, 'INSERT')
       or not has_table_privilege('authenticated', 'public.' || tbl, 'DELETE') then
      raise exception 'Catalog creation or removal privilege changed for %', tbl;
    end if;
  end loop;
  if not has_column_privilege('authenticated', 'public.products', 'price_egp', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.products', 'description_ar', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.coupons', 'discount_percent', 'UPDATE') then
    raise exception 'Catalog editing privilege missing';
  end if;
end $$;
