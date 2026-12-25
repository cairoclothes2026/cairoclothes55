-- Limit all stored files, including unattached uploads. The existing 20-image
-- listing quota remains unchanged. Two concurrent replacement uploads fit.
begin;
set local lock_timeout = '3s';
create function merchant_limits.storage_room(object_path text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare folder text := split_part(object_path, '/', 1);
begin
  if current_setting('transaction_isolation') <> 'read committed' or
    not exists (
      select 1 from public.store_members m join public.stores s on s.id=m.store_id
      where m.store_id::text=folder and m.profile_id=auth.uid()
        and m.member_role in ('owner','manager') and s.status='active'
        and s.admin_archived_at is null
    ) then return false; end if;
  -- Separate statements ensure a fresh count after waiting on another writer.
  perform pg_advisory_xact_lock(hashtextextended(folder, 37));
  return (select count(*) < 22 from (
    select 1 from storage.objects o where o.bucket_id='product-images'
      and o.name like folder || '/%' and o.name <> object_path limit 22
  ) existing);
end;
$$;
revoke all on function merchant_limits.storage_room(text) from public,anon,authenticated,service_role;
grant execute on function merchant_limits.storage_room(text) to authenticated;

create policy product_file_capacity on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'product-images' or merchant_limits.storage_room(name));
-- Moves must respect the destination too. Overwriting an existing name consumes no new slot.
create policy product_move_capacity on storage.objects as restrictive for update to authenticated
  using (true) with check (bucket_id <> 'product-images' or merchant_limits.storage_room(name));
commit;
