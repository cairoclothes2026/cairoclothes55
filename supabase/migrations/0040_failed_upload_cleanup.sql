-- Allow the Storage API to find exactly one failed upload by the same session.
-- No direct writes to storage.objects or changes to existing policies.
begin;
set local lock_timeout = '3s';

create table merchant_limits.failed_uploads (
  object_name text primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null,
  uploaded_at timestamptz not null,
  claimed_at timestamptz not null default clock_timestamp()
);
alter table merchant_limits.failed_uploads enable row level security;
revoke all on merchant_limits.failed_uploads from public, anon, authenticated, service_role;
create index failed_uploads_expiry on merchant_limits.failed_uploads(claimed_at);

-- Only callers who own a recent upload in their current, active store. The
-- submitted path must match the exact UUID filename used by the merchant route.
create function public.request_failed_upload_cleanup(p_store_id uuid, p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.require_legal_session();
  uploaded timestamptz;
begin
  if current_setting('transaction_isolation') <> 'read committed'
     or p_store_id is null or p_path is null
     or p_path !~ ('^' || p_store_id::text || '/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}[.](jpg|png|webp)$')
     or not public.legal_session_has_access()
     or not exists (
       select 1 from public.store_members m join public.stores s on s.id = m.store_id
       where m.store_id = p_store_id and m.profile_id = actor and m.member_role in ('owner','manager')
         and s.status = 'active' and s.admin_archived_at is null
         and not public.self_deletion_store_pending(s.id)
     ) then return false; end if;

  -- Same per-store advisory key as 0037. No lock on a Storage table.
  perform pg_advisory_xact_lock(hashtextextended(p_store_id::text,37));
  select o.created_at into uploaded from storage.objects o
    where o.bucket_id = 'product-images' and o.name = p_path and o.owner_id = actor::text
      and o.created_at between clock_timestamp() - interval '10 minutes' and clock_timestamp();
  if not found or not public.self_deletion_image_unused(p_path, '{}'::uuid[]) then
    return false;
  end if;

  delete from merchant_limits.failed_uploads where claimed_at < clock_timestamp() - interval '10 minutes';
  insert into merchant_limits.failed_uploads(object_name, store_id, actor_id, session_id, uploaded_at)
    values (p_path, p_store_id, actor, (auth.jwt()->>'session_id')::uuid, uploaded)
    on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.request_failed_upload_cleanup(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.request_failed_upload_cleanup(uuid,text) to authenticated;

-- A successful claim makes the orphan visible only to the uploader for one
-- minute. Existing DELETE rules still authorize the final Storage API removal.
create function merchant_limits.own_failed_upload(p_name text, p_uploaded timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from merchant_limits.failed_uploads f
    join public.store_members m on m.profile_id = f.actor_id and m.store_id = f.store_id
    join public.stores s on s.id = m.store_id
    where f.object_name = p_name and f.uploaded_at = p_uploaded
      and f.actor_id = auth.uid() and f.session_id = nullif(auth.jwt()->>'session_id','')::uuid
      and f.claimed_at > statement_timestamp() - interval '1 minute'
      and m.member_role in ('owner','manager') and s.status = 'active' and s.admin_archived_at is null
      and not public.self_deletion_store_pending(s.id) and public.feedback_account_active()
      and public.self_deletion_image_unused(p_name, '{}'::uuid[])
  )
$$;
revoke all on function merchant_limits.own_failed_upload(text,timestamptz) from public, anon, authenticated, service_role;
grant execute on function merchant_limits.own_failed_upload(text,timestamptz) to authenticated;
create policy read_own_failed_upload on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and owner_id = (select auth.uid())::text
         and merchant_limits.own_failed_upload(name,created_at));

-- Keep a claimed path unavailable to concurrent saves for longer than the
-- permission window. The photo check from 0033 runs afterwards and still
-- requires the actual object. Ordinary edits without image changes are exempt.
create function merchant_limits.guard_claimed_upload() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.store_id = old.store_id and new.images is not distinct from old.images then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.store_id::text,37));
  if exists (
    select 1 from unnest(new.images) as image(url)
    join merchant_limits.failed_uploads f on f.object_name = split_part(image.url, '/product-images/', 2)
    where f.store_id = new.store_id and f.claimed_at > clock_timestamp() - interval '10 minutes'
  ) then raise exception 'product_image_required' using errcode = '23514'; end if;
  return new;
end;
$$;
revoke all on function merchant_limits.guard_claimed_upload() from public, anon, authenticated, service_role;
create trigger products_guard_claimed_upload before insert or update of images, store_id
  on public.products for each row execute function merchant_limits.guard_claimed_upload();
commit;
