-- Security audit hardening (Nov 2026). Run manually in the Supabase SQL editor.
-- Changes are transactional. Existing catalog entries are preserved.
set local lock_timeout = '2s';

-- 1) Store map links: the API only accepts Google Maps links, but members can also
--    write stores.location_url directly. Enforce the same rule in the database,
--    only when the value is inserted or changed (older rows stay editable).
create function public.require_maps_location_url() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.location_url is not distinct from old.location_url then
    return new;
  end if;
  if new.location_url is not null and (
    length(new.location_url) > 1000
    or new.location_url !~ '^https://((www\.)?google\.com/maps([/?#]|$)|maps\.google\.com/([?#]|maps([/?#]|$)|$)|maps\.app\.goo\.gl/[a-zA-Z0-9_-]+/?([?#]|$)|goo\.gl/maps(/|[?#]|$))'
  ) then
    raise exception 'invalid_location_url' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.require_maps_location_url() from public, anon, authenticated, service_role;

drop trigger if exists stores_require_maps_location_url on public.stores;
create trigger stores_require_maps_location_url
before insert or update of location_url on public.stores
for each row execute function public.require_maps_location_url();

-- 2) Product photos: 0025 only checked photos on INSERT. Check them whenever the
--    images array changes, so a member cannot point a listing at an outside URL.
--    An update that keeps the same first photo is left alone (older products).
create or replace function public.require_new_product_photo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_image text;
  v_path text;
begin
  if tg_op = 'UPDATE' and new.store_id = old.store_id and new.images is not distinct from old.images then
    return new;
  end if;
  if coalesce(cardinality(new.images), 0) not between 1 and 5 then
    raise exception 'product_image_required' using errcode = '23514';
  end if;
  foreach v_image in array new.images loop
    v_path := substring(v_image from '^https://njngevsrmxecrpwfhzdx[.]supabase[.]co/storage/v1/object/public/product-images/(.+)$');
    if v_path is null or split_part(v_path, '/', 1) <> new.store_id::text
      or not exists (select 1 from storage.objects where bucket_id = 'product-images' and name = v_path) then
      raise exception 'product_image_required' using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.require_new_product_photo() from public, anon, authenticated, service_role;

drop trigger if exists require_photo_on_product_creation on public.products;
create trigger require_photo_on_product_creation
before insert or update of images,store_id on public.products
for each row execute function public.require_new_product_photo();

-- 3) Click counts: clients may only supply the product. session_id, profile_id and
--    created_at can no longer be forged through the public REST endpoint.
revoke insert on public.product_views from anon, authenticated;
grant insert (product_id) on public.product_views to anon, authenticated;


-- Public catalog projection. Owner/manager workflows use membership and public fields.
revoke select on public.stores from anon, authenticated;
grant select(id,slug,name_ar,name_en,area_id,description_ar,description_en,address_ar,address_en,
  phone,whatsapp,location_url,latitude,longitude,status,created_at,updated_at) on public.stores to anon,authenticated;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p join auth.users u on u.id=p.id
 join auth.sessions s on s.user_id=u.id and s.id=nullif(auth.jwt()->>'session_id','')::uuid
 where p.id=auth.uid() and p.role='admin' and u.deleted_at is null
 and (s.not_after is null or s.not_after>now()) and (u.banned_until is null or u.banned_until<=now()))
$$;
create function public.admin_store_summaries() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.require_active_platform_admin();
 return (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) from
 (select id,owner_id,slug,name_ar,name_en,area_id,address_ar,address_en,contact_name,phone,status,admin_archived_at,admin_archive_previous_status,created_at from public.stores) t);
end $$;
revoke all on function public.admin_store_summaries() from public,anon;
grant execute on function public.admin_store_summaries() to authenticated;

create or replace function public.feedback_account_active() returns boolean
language sql stable set search_path='' as $$
 select public.legal_session_has_access() and exists(select 1 from auth.sessions s
 join auth.users u on u.id=s.user_id join public.profiles p on p.id=u.id
 where u.id=auth.uid() and s.id=nullif(auth.jwt()->>'session_id','')::uuid and p.shopper_deleted_at is null
 and (p.shopper_sessions_revoked_at is null or s.created_at>=p.shopper_sessions_revoked_at)
 and (s.not_after is null or s.not_after>now()) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;

create function public.limit_pending_applications() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='pending' and new.owner_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text,33));
   if exists(select 1 from public.stores where owner_id=new.owner_id and account_purge_started_at is not null)
     or (select count(*) from public.stores where owner_id=new.owner_id and status='pending' and id<>new.id)>=10 then
      raise exception 'application_unavailable' using errcode='23514';
   end if;
 end if;
 return new;
end $$;
revoke all on function public.limit_pending_applications() from public,anon,authenticated;
create trigger stores_limit_pending before insert or update of status,owner_id on public.stores
 for each row execute function public.limit_pending_applications();
create or replace function public.permanently_delete_archived_account(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.require_active_platform_admin();
  v_store_id uuid;
  v_owner_id uuid;
  v_archived_at timestamptz;
  v_purge_started_at timestamptz;
  v_role public.app_role;
  v_account_type text;
  v_shopper_deleted_at timestamptz;
  v_files jsonb;
begin
  if p_id is null or p_kind is null or p_kind not in ('shopper', 'store') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  if p_kind = 'store' then
    select id, owner_id, admin_archived_at, account_purge_started_at
    into v_store_id, v_owner_id, v_archived_at, v_purge_started_at
    from public.stores where id = p_id for update;
    if not found then
      raise exception 'record_not_found' using errcode = 'P0002';
    end if;
    if v_archived_at is null then
      raise exception 'record_not_archived' using errcode = '55000';
    end if;
  else
    v_owner_id := p_id;
  end if;

  if v_owner_id is not null then
    select p.role, p.account_type, p.shopper_deleted_at
    into v_role, v_account_type, v_shopper_deleted_at
    from public.profiles p join auth.users u on u.id = p.id
    where p.id = v_owner_id for update of p, u;
    if not found then
      raise exception 'record_not_found' using errcode = 'P0002';
    end if;
    if p_kind = 'store' and exists (select 1 from public.stores where owner_id = v_owner_id and id <> v_store_id) then
      raise exception 'account_linked_to_other_stores' using errcode='55000';
    end if;
    if v_owner_id = v_actor or v_role <> 'customer'
      or (p_kind = 'shopper' and v_account_type <> 'customer')
      or (p_kind = 'store' and v_account_type <> 'merchant')
      or exists (select 1 from public.platform_audit_log where actor_id = v_owner_id)
      or exists (select 1 from public.shopper_account_audit where actor_id = v_owner_id) then
      raise exception 'protected_account' using errcode = '55000';
    end if;
    if p_kind = 'shopper' and v_shopper_deleted_at is null then
      raise exception 'record_not_archived' using errcode = '55000';
    end if;
  end if;

  if v_store_id is not null then
    select jsonb_agg(f.name order by f.name) into v_files
    from (
      select o.name from storage.objects o
      where o.bucket_id = 'product-images' and o.name like v_store_id::text || '/%'
        and not public.store_image_used_elsewhere(v_store_id, o.name)
      order by o.name limit 100
    ) f;

    if v_files is not null then
      if v_purge_started_at is null then
        update public.stores set account_purge_started_at = now(), status = 'paused' where id = v_store_id;
        if v_owner_id is not null then
          update auth.users set banned_until = greatest(banned_until, now() + interval '100 years') where id = v_owner_id;
          update public.profiles set shopper_sessions_revoked_at = clock_timestamp() where id = v_owner_id;
          delete from auth.sessions where user_id = v_owner_id;
        end if;
      end if;
      return jsonb_build_object('deleted', false, 'image_paths', v_files);
    end if;

    delete from public.platform_audit_log where store_id = v_store_id;
    delete from public.coupon_redemptions r using public.coupons c
    where r.coupon_id = c.id and c.store_id = v_store_id;
    delete from public.stores where id = v_store_id;
  end if;

  if v_owner_id is not null then
    delete from public.shopper_account_audit where shopper_id = v_owner_id;
    delete from public.coupon_redemptions where customer_profile_id = v_owner_id;
    delete from public.product_views where profile_id = v_owner_id;
    -- The owner FK nulls ownership of other stores and membership FKs remove
    -- this user's access. Neither deletes the other stores or their content.
    delete from auth.users where id = v_owner_id;
  end if;

  return jsonb_build_object('deleted', true);
end;
$$;

revoke all on function public.permanently_delete_archived_account(text, uuid) from public, anon;
grant execute on function public.permanently_delete_archived_account(text, uuid) to authenticated;
-- Clicks enter through the website. The Worker credential is scoped to this operation.
create schema if not exists click_ingest;
revoke all on schema click_ingest from public,anon,authenticated;
create table click_ingest.worker_key (id boolean primary key check(id), digest bytea not null);
create table click_ingest.minute_usage (visitor text primary key, minute timestamptz not null, used integer not null);
create index minute_usage_expiry on click_ingest.minute_usage(minute);
alter table public.product_views add column event_id uuid unique;
revoke insert(product_id) on public.product_views from anon,authenticated;

create function public.record_catalog_click(p_key text,p_visitor text,p_event uuid,p_product uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare
  bucket timestamptz := date_trunc('minute',statement_timestamp());
  n integer;
begin
  if not exists(select 1 from click_ingest.worker_key where digest=sha256(convert_to(p_key,'UTF8')))
    then raise exception 'access_denied' using errcode='42501'; end if;
  if p_visitor is null or p_visitor !~ '^[a-f0-9]{64}$' or p_event is null then return 400; end if;
  if not exists(select 1 from public.products p join public.stores s on p.store_id=s.id
    where p.id=p_product and p.active and s.status='active' and s.admin_archived_at is null
    and not public.self_deletion_store_pending(s.id)) then return 404; end if;
  delete from click_ingest.minute_usage where minute < bucket - interval '2 minutes';
  insert into click_ingest.minute_usage as u values(p_visitor,bucket,1)
    on conflict(visitor) do update set minute=excluded.minute,used=case when u.minute=bucket then u.used+1 else 1 end
    where u.minute<>bucket or u.used<30 returning used into n;
  if n is null then return 429; end if;
  insert into public.product_views(product_id,event_id) values(p_product,p_event) on conflict(event_id) do nothing;
  return 204;
end $$;
revoke all on function public.record_catalog_click(text,text,uuid,uuid) from public;
grant execute on function public.record_catalog_click(text,text,uuid,uuid) to anon,authenticated;
create function public.check_catalog_write_limits() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='stores' then
   if (tg_op='INSERT' or (new.name_ar,new.name_en,new.address_ar,new.address_en,new.contact_name,new.description_ar,new.description_en)
    is distinct from (old.name_ar,old.name_en,old.address_ar,old.address_en,old.contact_name,old.description_ar,old.description_en))
    and (greatest(length(new.name_ar),length(new.name_en),length(new.contact_name))>120 or greatest(length(new.address_ar),length(new.address_en))>240
    or greatest(length(new.description_ar),length(new.description_en))>500) then raise exception 'invalid_store_details' using errcode='23514'; end if;
   if (tg_op='INSERT' or new.phone is distinct from old.phone) and new.phone !~ '^\+?[0-9]{7,15}$'
    or (tg_op='INSERT' or new.whatsapp is distinct from old.whatsapp) and new.whatsapp !~ '^\+?[0-9]{7,15}$' then raise exception 'invalid_contact' using errcode='23514'; end if;
 else
   if (tg_op='INSERT' or (new.name_ar,new.name_en,new.description_ar,new.description_en,new.price_egp,new.sizes)
    is distinct from (old.name_ar,old.name_en,old.description_ar,old.description_en,old.price_egp,old.sizes))
    and (greatest(length(new.name_ar),length(new.name_en))>120 or greatest(length(new.description_ar),length(new.description_en))>500
    or new.price_egp>10000000 or cardinality(new.sizes)>20) then raise exception 'invalid_product_details' using errcode='23514'; end if;
 end if;
 return new;
end $$;
revoke all on function public.check_catalog_write_limits() from public,anon,authenticated;
create trigger check_store_write_limits before insert or update on public.stores for each row execute function public.check_catalog_write_limits();
create trigger check_product_write_limits before insert or update on public.products for each row execute function public.check_catalog_write_limits();
