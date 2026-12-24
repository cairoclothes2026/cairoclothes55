set local lock_timeout = '3s';
create function public.cc_validate_sale_10() returns trigger
language plpgsql security invoker set search_path = '' as $guard$
declare sale_piastres numeric;
begin
  if tg_op = 'UPDATE' then
    if new.price_egp is not distinct from old.price_egp and
       new.discount_percent is not distinct from old.discount_percent then
      return new;
    end if;
  end if;
  sale_piastres := round(new.price_egp * (100 - new.discount_percent), 0);
  if mod(sale_piastres, 1000) <> 0 or
     (sale_piastres = 0 and new.price_egp > 0 and new.discount_percent < 100) then
    raise exception using errcode = '23514', message = 'sale_multiple_10_required';
  end if;
  return new;
end
$guard$;
revoke all on function public.cc_validate_sale_10() from public, anon, authenticated;

-- Verify the trigger on temporary fixtures before attaching it to the catalog.
create temporary table cc_test_sale_10 (
  id integer primary key, price_egp numeric(10,2) not null, discount_percent numeric(5,2) not null
) on commit drop;
insert into pg_temp.cc_test_sale_10 values (1,510,15);
create trigger cc_validate_sale_10 before insert or update of price_egp,discount_percent
  on pg_temp.cc_test_sale_10 for each row execute function public.cc_validate_sale_10();
do $check$
begin
  update pg_temp.cc_test_sale_10 set price_egp=510 where id=1;
  insert into pg_temp.cc_test_sale_10 values (2,529.41,15),(3,430,0),(4,500,100),(5,0,0);
  begin
    update pg_temp.cc_test_sale_10 set discount_percent=10 where id=1;
    raise exception 'invalid discount change was accepted';
  exception when check_violation then if sqlerrm <> 'sale_multiple_10_required' then raise; end if; end;
  begin
    insert into pg_temp.cc_test_sale_10 values (6,500,15);
    raise exception 'invalid sale was accepted';
  exception when check_violation then if sqlerrm <> 'sale_multiple_10_required' then raise; end if; end;
  begin
    insert into pg_temp.cc_test_sale_10 values (7,0.01,99.99);
    raise exception 'accidental free item was accepted';
  exception when check_violation then if sqlerrm <> 'sale_multiple_10_required' then raise; end if; end;
end
$check$;
drop table pg_temp.cc_test_sale_10;
drop trigger cc_validate_sale_50 on public.products;
drop function public.cc_validate_sale_50();
create trigger cc_validate_sale_10 before insert or update of price_egp,discount_percent
  on public.products for each row execute function public.cc_validate_sale_10();
