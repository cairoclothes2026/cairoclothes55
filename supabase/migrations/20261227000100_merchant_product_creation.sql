-- A lost HTTP response must not turn a retry into a second listing. Keep the
-- request key out of the public catalog, including when the first photo changes.
begin;
set local lock_timeout = '3s';

create table merchant_limits.product_creations (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  request_id uuid not null,
  -- Remember a deletion so that a delayed retry cannot resurrect the listing.
  product_id uuid unique references public.products(id) on delete set null,
  primary key (actor_id, store_id, request_id)
);
create index product_creations_by_store on merchant_limits.product_creations(store_id);
alter table merchant_limits.product_creations enable row level security;
revoke all on merchant_limits.product_creations from public, anon, authenticated, service_role;
grant select, insert on merchant_limits.product_creations to authenticated;
create policy merchant_own_creations on merchant_limits.product_creations to authenticated
  using (actor_id = (select auth.uid()) and exists (
    select 1 from public.store_members m join public.stores s on s.id=m.store_id
    where m.profile_id = (select auth.uid()) and m.store_id=product_creations.store_id
      and m.member_role in ('owner','manager') and s.status='active'
  ));
create policy merchant_creation_store on merchant_limits.product_creations as restrictive
  for insert to authenticated with check (exists (
    select 1 from public.products p
    where p.id=product_creations.product_id and p.store_id=product_creations.store_id
  ));

-- Only the submitting account's own upload can be resumed after Storage returned
-- a duplicate name. No Storage metadata or extra object permissions are exposed.
create function merchant_limits.owns_product_upload(p_store_id uuid, p_image text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.legal_session_has_access() and exists (
    select 1 from public.store_members m join public.stores s on s.id=m.store_id
    where m.profile_id=auth.uid() and m.store_id=p_store_id
      and m.member_role in ('owner','manager') and s.status='active' and s.admin_archived_at is null
  ) and exists (
    select 1 from storage.objects o where o.bucket_id='product-images'
      and o.owner_id=auth.uid()::text and split_part(o.name,'/',1)=p_store_id::text
      and o.name=split_part(p_image,'/product-images/',2)
  )
$$;
revoke all on function merchant_limits.owns_product_upload(uuid,text) from public, anon, authenticated, service_role;
grant execute on function merchant_limits.owns_product_upload(uuid,text) to authenticated;

-- Omitting p_product performs only the replay lookup. The write runs as the
-- caller with the existing column grants, RLS, quota and photo triggers.
create function public.merchant_create_product(p_store_id uuid, p_request_id uuid, p_product jsonb default null)
returns setof public.products language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  listing uuid;
  draft public.products;
begin
  if actor is null or p_request_id is null or not exists (
    select 1 from public.store_members m join public.stores s on s.id=m.store_id
    where m.profile_id=actor and m.store_id=p_store_id
      and m.member_role in ('owner','manager') and s.status='active'
  ) then raise exception 'store_access_denied' using errcode='42501'; end if;

  if p_product is not null then
    -- Same lock as attachment and cleanup. Re-read the committed result after
    -- waiting. The unique constraint also rolls back a competing insert.
    perform pg_advisory_xact_lock(hashtextextended(p_store_id::text,37));
  end if;
  select c.product_id into listing from merchant_limits.product_creations c
    where c.actor_id=actor and c.store_id=p_store_id and c.request_id=p_request_id;
  if found then
    if listing is null then raise exception 'product_deleted' using errcode='P0002'; end if;
    -- Only a new commit returns a row on submit. A competing writer uses
    -- the read-only branch so it can respond as a replay, without another job.
    if p_product is not null then return; end if;
  elsif p_product is null then
    return;
  else
    draft := jsonb_populate_record(null::public.products, p_product);
    if not merchant_limits.owns_product_upload(p_store_id, draft.images[1]) then
      raise exception 'product_image_required' using errcode='23514';
    end if;
    insert into public.products (store_id, name_ar, name_en, description_ar, description_en,
      category, price_egp, discount_percent, sizes, colors, images, available, active, piece_type, pattern, fabric)
    values (p_store_id, draft.name_ar, draft.name_en, draft.description_ar, draft.description_en,
      draft.category, draft.price_egp, draft.discount_percent, draft.sizes, draft.colors, draft.images,
      draft.available, true, draft.piece_type, draft.pattern, draft.fabric)
    returning id into listing;
    insert into merchant_limits.product_creations (actor_id, store_id, request_id, product_id)
      values (actor, p_store_id, p_request_id, listing);
  end if;
  return query select p.* from public.products p where p.id=listing and p.store_id=p_store_id;
end;
$$;
revoke all on function public.merchant_create_product(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.merchant_create_product(uuid,uuid,jsonb) to authenticated;
commit;
