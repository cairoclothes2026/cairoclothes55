-- One atomic cutover. Legacy evidence stays byte-for-byte intact, including
-- detached records. Never copy identities or old events to the new log.
begin;
set local lock_timeout = '5s';
lock table public.legal_registration_config in share row exclusive mode;
do $$
begin
  if not exists (select 1 from public.legal_registration_config where singleton and version = '2026-11-23-v2') then
    raise exception 'unexpected_previous_legal_version';
  end if;
end;
$$;

create schema cc_privacy;
revoke all on schema cc_privacy from public, anon, authenticated, service_role;

drop function public.list_legal_acceptances(text,bigint,text);
alter table public.legal_acceptances set schema cc_privacy;
alter table cc_privacy.legal_acceptances rename to legacy_acceptances;
drop trigger capture_acceptance_email on cc_privacy.legacy_acceptances;
drop function public.capture_acceptance_email();
revoke all on cc_privacy.legacy_acceptances from public, anon, authenticated, service_role;
create trigger archive_closed before insert on cc_privacy.legacy_acceptances
  for each statement execute function public.reject_legal_record_change();

create table cc_privacy.subjects (
  account_id uuid primary key references auth.users(id) on delete cascade,
  subject_id uuid not null unique default gen_random_uuid()
);

create table public.legal_acceptances (
  id bigint generated always as identity primary key,
  subject_id uuid not null references cc_privacy.subjects(subject_id) on delete cascade,
  document_id text not null,
  version text not null,
  document_hash text not null check (document_hash ~ '^[0-9a-f]{64}$'),
  event_kind text not null check (
    (document_id = 'privacy' and event_kind = 'acknowledged') or
    (document_id <> 'privacy' and event_kind = 'accepted')
  ),
  locale text not null check (locale in ('ar','en')),
  accepted_at timestamptz not null,
  foreign key (document_id, version) references public.legal_document_versions(document_id, version),
  unique (subject_id, document_id, version)
);
create index legal_acceptances_document_version_idx on public.legal_acceptances(document_id,version);
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from public, anon, authenticated, service_role;
revoke all on sequence public.legal_acceptances_id_seq from public, anon, authenticated, service_role;

-- Optional permissions are separate from contract acceptance and notice acknowledgement.
-- No optional permission is inferred from signing up. No public write endpoint.
create table cc_privacy.choices (
  event_id uuid primary key,
  subject_id uuid not null references cc_privacy.subjects(subject_id) on delete cascade,
  purpose text not null check (purpose ~ '^[a-z][a-z0-9_]{0,63}$'),
  version text not null check (version ~ '^[a-zA-Z0-9._-]{1,64}$'),
  document_hash text not null check (document_hash ~ '^[0-9a-f]{64}$'),
  locale text not null check (locale in ('ar','en')),
  event_kind text not null check (event_kind in ('granted','withdrawn')),
  recorded_at timestamptz not null default clock_timestamp(),
  ordinal bigint generated always as identity
);
create index choices_by_subject on cc_privacy.choices(subject_id, purpose, ordinal desc);
create function cc_privacy.record_choice(p_account uuid, p_purpose text, p_version text, p_hash text,
  p_locale text, p_grant boolean, p_event uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_subject uuid;
  v_kind text := case when p_grant then 'granted' else 'withdrawn' end;
begin
  if p_grant is null or p_event is null then
    raise exception 'choice_required' using errcode='22023';
  end if;
  perform 1 from auth.users where id=p_account and deleted_at is null for update;
  if not found then raise exception 'account_unavailable' using errcode='P0002'; end if;
  insert into cc_privacy.subjects(account_id) values(p_account) on conflict do nothing;
  select subject_id into strict v_subject from cc_privacy.subjects where account_id=p_account;
  insert into cc_privacy.choices(event_id,subject_id,purpose,version,document_hash,locale,event_kind)
    values(p_event,v_subject,p_purpose,p_version,p_hash,p_locale,v_kind) on conflict(event_id) do nothing;
  if not found and not exists (
    select 1 from cc_privacy.choices where event_id=p_event and subject_id=v_subject
      and purpose=p_purpose and version=p_version and document_hash=p_hash and locale=p_locale and event_kind=v_kind
  ) then raise exception 'choice_event_conflict' using errcode='22023'; end if;
end;
$$;

-- Delete only via removal of a subject, in the same transaction as account deletion.
create function cc_privacy.require_unlinked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from cc_privacy.subjects where subject_id=old.subject_id) then
    raise exception 'legal_record_is_append_only' using errcode='42501';
  end if;
  return old;
end;
$$;
create trigger legal_acceptances_immutable before update or truncate on public.legal_acceptances
  for each statement execute function public.reject_legal_record_change();
create trigger legal_acceptances_unlinked before delete on public.legal_acceptances
  for each row execute function cc_privacy.require_unlinked();
create trigger choices_immutable before update or truncate on cc_privacy.choices
  for each statement execute function public.reject_legal_record_change();
create trigger choices_unlinked before delete on cc_privacy.choices
  for each row execute function cc_privacy.require_unlinked();
create function cc_privacy.forget_soft_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from cc_privacy.subjects where account_id=new.id;
  return new;
end;
$$;
create trigger forget_soft_deleted_evidence after update of deleted_at on auth.users
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function cc_privacy.forget_soft_deleted();

-- Case and responsible reviewer are opaque references to a separately documented
-- decision. Only explicitly selected documents are held; no subject or event ID.
create table cc_privacy.holds (
  case_id uuid primary key,
  basis text not null check (basis in ('dispute','obligation')),
  reviewer_id uuid not null,
  reviewed_at timestamptz not null default now(),
  review_due_at timestamptz not null default now()+interval '90 days'
);
create index holds_due on cc_privacy.holds(review_due_at);
create table cc_privacy.held_evidence (
  case_id uuid not null references cc_privacy.holds(case_id) on delete cascade,
  document_id text not null,
  version text not null,
  document_hash text not null,
  locale text not null,
  event_kind text not null,
  accepted_at timestamptz not null,
  primary key(case_id,document_id,version)
);
create function cc_privacy.open_hold(p_case uuid,p_basis text,p_owner uuid,p_ids bigint[]) returns void
language plpgsql set search_path = '' as $$
declare v_count integer;
begin
  if coalesce(cardinality(p_ids),0) not between 1 and 4 then
    raise exception 'explicit_documents_required' using errcode='22023';
  end if;
  insert into cc_privacy.holds(case_id,basis,reviewer_id) values(p_case,p_basis,p_owner);
  perform 1 from public.legal_acceptances where id=any(p_ids) for share;
  if (select count(distinct subject_id) from public.legal_acceptances where id=any(p_ids)) <> 1 then
    raise exception 'one_subject_required' using errcode='22023';
  end if;
  insert into cc_privacy.held_evidence(case_id,document_id,version,document_hash,locale,event_kind,accepted_at)
    select p_case,document_id,version,document_hash,locale,event_kind,accepted_at
    from public.legal_acceptances where id=any(p_ids);
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_ids) then raise exception 'invalid_documents' using errcode='22023'; end if;
end;
$$;
create function cc_privacy.review_hold(p_case uuid,p_end boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if p_end is null then raise exception 'decision_required' using errcode='22023'; end if;
  if p_end then
    delete from cc_privacy.holds where case_id=p_case;
  else
    update cc_privacy.holds set reviewed_at=now(), review_due_at=now()+interval '90 days'
      where case_id=p_case;
  end if;
  if not found then raise exception 'hold_unavailable' using errcode='P0002'; end if;
end;
$$;

alter table cc_privacy.subjects enable row level security;
alter table cc_privacy.holds enable row level security;
alter table cc_privacy.held_evidence enable row level security;
alter table cc_privacy.choices enable row level security;
revoke all on all tables in schema cc_privacy from public, anon, authenticated, service_role;
revoke all on all sequences in schema cc_privacy from public, anon, authenticated, service_role;
revoke all on all functions in schema cc_privacy from public, anon, authenticated, service_role;

-- The archived proof can only answer the existing eligibility checks. A
-- merchant must have its extra documents, without recording an account type.
create function cc_privacy.signed_for(p_account uuid,p_type text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from cc_privacy.legacy_acceptances a
    where a.account_id=p_account and a.document_id='terms' and a.account_type=p_type
  ) or exists (
    select 1 from cc_privacy.subjects s join public.legal_acceptances a using(subject_id)
    where s.account_id=p_account
    group by a.version
    having count(*)=case when p_type='merchant' then 4 else 2 end
      and bool_or(a.document_id='terms') and bool_or(a.document_id='privacy')
      and bool_or(a.document_id='merchant-agreement')=(p_type='merchant')
  );
$$;
revoke all on function cc_privacy.signed_for(uuid,text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.legal_account_access_allowed(p_account_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = p_account_id and u.deleted_at is null
      and (
        p.role = 'admin'::public.app_role
        or not exists (
          select 1 from public.legal_registration_config c
          where c.singleton and u.created_at >= c.effective_at
        )
        or cc_privacy.signed_for(p.id,p.account_type)
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.self_deletion_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with eligible as (
    select p.id, p.account_type, s.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    join auth.sessions s on s.user_id = p.id and s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    where p.id = auth.uid() and p.role = 'customer' and p.shopper_deleted_at is null
      and (p.shopper_sessions_revoked_at is null or s.created_at >= p.shopper_sessions_revoked_at)
      and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and cc_privacy.signed_for(p.id,p.account_type)
  )
  select jsonb_build_object(
    'eligible', exists (select 1 from eligible),
    'account_type', (select account_type from eligible),
    'pending', exists (
      select 1 from public.account_self_deletion_jobs j join eligible e on e.id = j.account_id
    ),
    'recent_authentication', exists (select 1 from eligible where created_at >= now() - interval '10 minutes')
  );
$function$;

CREATE OR REPLACE FUNCTION public.record_legal_acceptance(p_account_type text, p_locale text, p_version text, p_accepted boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_account_id uuid := public.require_legal_session();
  v_account_type text;
  v_role public.app_role;
  v_locked boolean;
  v_created_at timestamptz;
  v_provider text;
  v_subject uuid;
  v_effective_at timestamptz;
  v_version text;
  v_document_count integer;
begin
  if p_accepted is distinct from true then
    raise exception 'legal_acceptance_required' using errcode = '22023';
  end if;
  if p_account_type is null or p_account_type not in ('customer', 'merchant')
    or p_locale is null or p_locale not in ('ar', 'en') then
    raise exception 'invalid_legal_registration' using errcode = '22023';
  end if;

  -- Serialize repeated submissions and account type changes for the same user.
  select p.account_type, p.role, p.account_type_locked
    into v_account_type, v_role, v_locked
  from public.profiles p
  where p.id = v_account_id and p.shopper_deleted_at is null
  for update;
  if not found then
    raise exception 'profile_unavailable' using errcode = 'P0002';
  end if;

  select u.created_at, coalesce(nullif(u.raw_app_meta_data ->> 'provider', ''), 'email')
    into v_created_at, v_provider
  from auth.users u
  where u.id = v_account_id and u.deleted_at is null for share;
  if not found then raise exception 'account_unavailable' using errcode='P0002'; end if;
  select c.effective_at, c.version into v_effective_at, v_version
  from public.legal_registration_config c where c.singleton;

  if v_role = 'admin'::public.app_role or v_effective_at is null or v_created_at < v_effective_at then
    return jsonb_build_object('required', false, 'account_type', v_account_type,
      'can_choose_type', false, 'is_new', false);
  end if;

  if v_locked and p_account_type <> v_account_type then
    raise exception 'account_type_conflict' using errcode = '42501';
  end if;
  if public.legal_account_access_allowed(v_account_id) then
    return jsonb_build_object('required', false, 'account_type', v_account_type,
      'can_choose_type', false, 'is_new', true);
  end if;
  if p_version is distinct from v_version then
    raise exception 'legal_version_mismatch' using errcode = '22023';
  end if;

  if not v_locked then
    if v_provider in ('email', 'phone') or not exists (
      select 1 from auth.identities i where i.user_id = v_account_id and i.provider = v_provider
    ) then
      raise exception 'oauth_identity_required' using errcode = '42501';
    end if;
    update public.profiles
    set account_type = p_account_type, account_type_locked = true
    where id = v_account_id;
  end if;

  insert into cc_privacy.subjects(account_id) values(v_account_id) on conflict do nothing;
  select subject_id into strict v_subject from cc_privacy.subjects where account_id=v_account_id;
  insert into public.legal_acceptances (
    subject_id, document_id, version, document_hash, event_kind, locale, accepted_at
  )
  select v_subject, d.document_id, d.version, d.document_hash,
    case when d.document_id = 'privacy' then 'acknowledged' else 'accepted' end,
    p_locale, statement_timestamp()
  from public.legal_document_versions d
  where d.version = v_version
    and (p_account_type = 'merchant' or d.document_id in ('terms', 'privacy'));

  get diagnostics v_document_count = row_count;
  if v_document_count <> (case when p_account_type = 'merchant' then 4 else 2 end) then
    raise exception 'incomplete_legal_document_version' using errcode = '55000';
  end if;

  return jsonb_build_object('required', false, 'account_type', p_account_type,
    'can_choose_type', false, 'is_new', true);
end;
$function$;

create function public.list_minimal_legal_acceptances(
  p_before_id bigint default null, p_document_id text default null
) returns table (
  id bigint, document_id text, version text, document_hash text, event_kind text, locale text, accepted_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_active_platform_admin();
  if (p_document_id is not null and p_document_id not in ('terms','privacy','merchant-agreement','product-policy'))
    or (p_before_id is not null and p_before_id < 1) then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  return query
    select a.id,a.document_id,a.version,a.document_hash,a.event_kind,a.locale,a.accepted_at
    from public.legal_acceptances a
    where (p_document_id is null or a.document_id=p_document_id)
      and (p_before_id is null or a.id<p_before_id)
    order by a.id desc limit 50;
end;
$$;
revoke all on function public.list_minimal_legal_acceptances(bigint,text) from public, anon, authenticated, service_role;
grant execute on function public.list_minimal_legal_acceptances(bigint,text) to authenticated;

insert into public.legal_document_versions(document_id,version,document_hash) values
  ('terms', '2026-12-27-v3', 'b8278bdfcad0007dc99f5af3738553847450024dcb9dd87889fd5ec097bce6fa'),
  ('privacy', '2026-12-27-v3', 'b04a9b8f50a02814d4a904e63b0ead369f36066264b160608bfc8decf9006058'),
  ('merchant-agreement', '2026-12-27-v3', '0ed88f3d0013734b7725932983fb62a4657dc830ef1000067ad57854404b922b'),
  ('product-policy', '2026-12-27-v3', '0c7c3a0bb65290d6de6461b0105865078a956cd62cb02f16c386502f8af6031a');
update public.legal_registration_config set version='2026-12-27-v3' where singleton;
notify pgrst, 'reload schema';
commit;
