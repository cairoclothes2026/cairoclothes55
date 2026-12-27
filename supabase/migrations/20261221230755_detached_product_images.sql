-- 0040 already serializes attachment and cleanup per store, blocks reattachment
-- for ten minutes and limits Storage access to the active session for one minute.
-- A NULL product id still means a failed upload, with the original uploader rules.
begin;
set local lock_timeout = '3s';

alter table merchant_limits.failed_uploads add column detached_product_id uuid;
create index detached_images_by_session on merchant_limits.failed_uploads(actor_id,session_id)
  where detached_product_id is not null;

-- A fixed snapshot could miss a claim committed while waiting for the store
-- lock. Keep 0040's check, including during a concurrent DELETE of a product.
create or replace function merchant_limits.guard_claimed_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.store_id = old.store_id and new.images is not distinct from old.images then
    return new;
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'product_image_requires_fresh_snapshot' using errcode = '40001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text,37));
  if exists (
    select 1 from unnest(new.images) as image(url)
    join merchant_limits.failed_uploads f
      on f.object_name = split_part(split_part(split_part(image.url, '/product-images/', 2), '?', 1), '#', 1)
    where f.store_id = new.store_id and f.claimed_at > clock_timestamp() - interval '10 minutes'
  ) then raise exception 'product_image_required' using errcode = '23514'; end if;
  return new;
end;
$$;

-- The old row, never a client-supplied path, identifies what was detached.
-- Claims roll back with the mutation. No SQL writes to storage.objects.
create function merchant_limits.claim_detached_product_images() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  session_key uuid := nullif(auth.jwt()->>'session_id','')::uuid;
begin
  if tg_op = 'UPDATE' and new.images is not distinct from old.images then return null; end if;
  if actor is null or session_key is null or current_setting('transaction_isolation') <> 'read committed'
     or not public.feedback_account_active()
     or not exists (
       select 1 from public.store_members m join public.stores s on s.id = m.store_id
       where m.store_id = old.store_id and m.profile_id = actor and m.member_role in ('owner','manager')
         and s.status = 'active' and s.admin_archived_at is null and not public.self_deletion_store_pending(s.id)
     ) then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(old.store_id::text,37));
  delete from merchant_limits.failed_uploads where claimed_at < clock_timestamp() - interval '10 minutes';
  insert into merchant_limits.failed_uploads
      (object_name, store_id, actor_id, session_id, uploaded_at, detached_product_id)
    select o.name, old.store_id, actor, session_key, o.created_at, old.id
    from unnest(old.images) as image(url)
    join storage.objects o on o.bucket_id = 'product-images'
      and o.name = substring(image.url from '^https://njngevsrmxecrpwfhzdx[.]supabase[.]co/storage/v1/object/public/product-images/(.+)$')
    where o.name ~ ('^' || old.store_id::text || '/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.](jpg|jpeg|png|webp)$')
      and o.created_at is not null
      -- Runs as the private trigger owner: includes hidden, inactive and gallery references.
      and public.self_deletion_image_unused(o.name, '{}'::uuid[])
    on conflict do nothing;
  return null;
end;
$$;
revoke all on function merchant_limits.claim_detached_product_images() from public, anon, authenticated, service_role;
create trigger products_claim_detached_images after update of images or delete on public.products
  for each row execute function merchant_limits.claim_detached_product_images();

-- Another manager of the same store may have uploaded the previous photo.
-- Only the session that detached it can enumerate the exact object generation.
-- 0040's helper checks current membership, session, expiry and all references again.
create function merchant_limits.session_detached_images()
returns table(store_id uuid, product_id uuid, object_name text, uploaded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.store_id, f.detached_product_id, f.object_name, f.uploaded_at
  from merchant_limits.failed_uploads f
  where f.actor_id = auth.uid() and f.session_id = nullif(auth.jwt()->>'session_id','')::uuid
    and f.detached_product_id is not null and merchant_limits.own_failed_upload(f.object_name, f.uploaded_at)
$$;
revoke all on function merchant_limits.session_detached_images() from public, anon, authenticated, service_role;
grant execute on function merchant_limits.session_detached_images() to authenticated;
create policy read_own_detached_image on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (name, created_at) in (
    select object_name, uploaded_at from merchant_limits.session_detached_images()
  ));
-- The SELECT needed by remove() must not also enable 0005's UPDATE rule.
create policy block_detached_image_overwrite on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'product-images' or (name, created_at) not in (
    select object_name, uploaded_at from merchant_limits.session_detached_images()
  ))
  with check (bucket_id <> 'product-images' or (name, created_at) not in (
    select object_name, uploaded_at from merchant_limits.session_detached_images()
  ));

create function public.list_detached_product_images(p_store_id uuid, p_product_id uuid)
returns text[] language sql stable security invoker set search_path = '' as $$
  select array(
    select f.object_name from merchant_limits.session_detached_images() f
    join storage.objects o on o.bucket_id = 'product-images' and o.name = f.object_name and o.created_at = f.uploaded_at
    where f.store_id = p_store_id and f.product_id = p_product_id
    order by f.object_name
  )
$$;
revoke all on function public.list_detached_product_images(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.list_detached_product_images(uuid,uuid) to authenticated;
commit;
