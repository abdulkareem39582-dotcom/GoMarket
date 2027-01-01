-- ARCHIVAL REFERENCE ONLY — NOT AN ACTIVE MIGRATION.
-- Original path: supabase/migrations/20261210000000_seller_trust_moderation.sql
-- Historical source branch: feat/seller-trust-moderation
-- Original Git blob SHA: 65367bd62bb44a6590f6c15585f3077145d86ff7
-- This file is intentionally outside supabase/migrations so Supabase CLI will not apply it.
-- Do not move into the active migration directory or execute against any environment
-- without production-clone rehearsal, migration-history reconciliation, and explicit approval.
--
-- GoMarket seller trust and moderation hardening.
-- PREPARED FROM THE LIVE READ-ONLY CATALOG PREFLIGHT.
-- REVIEW ONLY: do not execute against production until the PR is reviewed,
-- tested in staging, and the user explicitly approves the migration.
--
-- Live assumptions verified 2026-12-10:
-- * user_moderation has user_id/status/suspended_until/reason/updated_by/updated_at.
-- * status CHECK currently permits suspended/permanently_banned only.
-- * expiry CHECK requires suspended_until for suspended and NULL for permanent ban.
-- * listings.status values include active/hidden/sold; owners can INSERT/UPDATE.
-- * listing_reports.reason CHECK excludes harassment.
-- * user_reports.reason is free text (3..1000 chars).
-- * existing admin_audit_logs accepts account_suspended/account_banned/account_restored.

begin;

-- 1. Support a first-class harassment reason for listing reports.
alter table public.listing_reports
  drop constraint if exists listing_reports_reason_check;
alter table public.listing_reports
  add constraint listing_reports_reason_check
  check (reason = any (array[
    'scam','counterfeit','prohibited_item','misleading',
    'duplicate','wrong_category','harassment','other'
  ]::text[]));

-- User report reasons are already free text; no reason enum migration is needed.
-- Add queue indexes requested for both report types.
create index if not exists listing_reports_status_created_idx
  on public.listing_reports (status, created_at desc);
create index if not exists user_reports_status_created_idx
  on public.user_reports (status, created_at desc);

-- 2. Append-only moderation event history.
create table if not exists public.user_moderation_events (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  target_user_id uuid not null references auth.users(id) on delete restrict,
  admin_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('suspend','restore','ban','operation_failed')),
  reason text,
  suspension_event_id uuid references public.user_moderation_events(id) on delete restrict,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint user_moderation_restore_event_check
    check (action <> 'restore' or suspension_event_id is not null)
);

-- Successful operation IDs are idempotency keys. Failure records may share the key.
create unique index if not exists user_moderation_events_operation_uidx
  on public.user_moderation_events (operation_id)
  where action <> 'operation_failed';
create index if not exists user_moderation_events_target_created_idx
  on public.user_moderation_events (target_user_id, created_at desc);
create index if not exists user_moderation_events_admin_created_idx
  on public.user_moderation_events (admin_id, created_at desc);

-- 3. Exact allow-list of listings paused by a particular suspension/ban event.
-- listing_id intentionally has no FK: history must retain the original UUID
-- even if a listing is subsequently deleted.
create table if not exists public.user_moderation_listing_snapshots (
  suspension_event_id uuid not null
    references public.user_moderation_events(id) on delete restrict,
  listing_id uuid not null,
  seller_id uuid not null references auth.users(id) on delete restrict,
  previous_status text not null check (previous_status = 'active'),
  paused_at timestamptz not null default now(),
  paused_updated_at timestamptz,
  restored_at timestamptz,
  restore_outcome text check (restore_outcome in (
    'restored','missing','owner_changed','status_changed',
    'modified_after_pause','expired','skipped'
  )),
  primary key (suspension_event_id, listing_id)
);
create index if not exists user_moderation_snapshots_listing_idx
  on public.user_moderation_listing_snapshots (listing_id);
create index if not exists user_moderation_snapshots_seller_idx
  on public.user_moderation_listing_snapshots (seller_id, paused_at desc);

-- 4. Keep user_moderation as current state. Restore sets status='active';
-- it never deletes the row. Existing status/expiry constraints were verified live.
alter table public.user_moderation
  alter column reason drop not null;
alter table public.user_moderation
  drop constraint if exists user_moderation_status_check;
alter table public.user_moderation
  add constraint user_moderation_status_check
  check (status in ('active','suspended','permanently_banned'));
alter table public.user_moderation
  drop constraint if exists user_moderation_expiry_check;
alter table public.user_moderation
  add constraint user_moderation_expiry_check
  check (
    (status = 'suspended' and suspended_until is not null)
    or (status in ('active','permanently_banned') and suspended_until is null)
  );
alter table public.user_moderation
  add column if not exists current_event_id uuid;
alter table public.user_moderation
  drop constraint if exists user_moderation_current_event_id_fkey;
alter table public.user_moderation
  add constraint user_moderation_current_event_id_fkey
  foreign key (current_event_id)
  references public.user_moderation_events(id) on delete restrict;

-- Index FK columns used for moderation joins and event retention checks.
create index if not exists user_moderation_current_event_id_idx
  on public.user_moderation (current_event_id)
  where current_event_id is not null;
create index if not exists user_moderation_updated_by_idx
  on public.user_moderation (updated_by)
  where updated_by is not null;
create index if not exists user_moderation_events_suspension_event_id_idx
  on public.user_moderation_events (suspension_event_id)
  where suspension_event_id is not null;

-- 5. Admin-only read access to history. Writes are only through SECURITY DEFINER RPCs.
alter table public.user_moderation_events enable row level security;
alter table public.user_moderation_listing_snapshots enable row level security;

drop policy if exists "Admins can view moderation events" on public.user_moderation_events;
create policy "Admins can view moderation events"
  on public.user_moderation_events for select to authenticated
  using (exists (
    select 1 from public.admin_users a where a.user_id = (select auth.uid())
  ));

drop policy if exists "Admins can view moderation listing snapshots" on public.user_moderation_listing_snapshots;
create policy "Admins can view moderation listing snapshots"
  on public.user_moderation_listing_snapshots for select to authenticated
  using (exists (
    select 1 from public.admin_users a where a.user_id = (select auth.uid())
  ));

grant usage on schema private to service_role;
revoke all on public.user_moderation_events from anon, authenticated, service_role;
revoke all on public.user_moderation_listing_snapshots from anon, authenticated, service_role;
grant select on public.user_moderation_events to authenticated, service_role;
grant select on public.user_moderation_listing_snapshots to authenticated, service_role;

-- Protect history tables from direct browser/service-role mutation. The
-- SECURITY DEFINER functions below execute as their owner and are the only writers.
create or replace function private.reject_moderation_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if current_user in ('anon','authenticated','service_role') then
    raise exception 'Moderation history is append-only and cannot be changed directly'
      using errcode = '42501';
  end if;
  raise exception 'Moderation history rows cannot be updated or deleted'
    using errcode = '42501';
end;
$function$;

drop trigger if exists moderation_events_immutable on public.user_moderation_events;
create trigger moderation_events_immutable
  before update or delete on public.user_moderation_events
  for each row execute function private.reject_moderation_history_mutation();

-- Snapshot rows are inserted by the moderation RPC and updated once to record
-- restoration outcome. Direct writes from API roles remain prohibited.
create or replace function private.guard_moderation_snapshot_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if current_user in ('anon','authenticated','service_role') then
    raise exception 'Moderation snapshots may only be changed by the moderation RPC'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

drop trigger if exists moderation_snapshots_guard on public.user_moderation_listing_snapshots;
create trigger moderation_snapshots_guard
  before insert or update or delete on public.user_moderation_listing_snapshots
  for each row execute function private.guard_moderation_snapshot_mutation();

-- 6. Database-wide guard against creating/reactivating active listings while
-- an account is currently suspended or permanently banned. Expired temporary
-- suspensions no longer block new activity; their old hidden listings still
-- require an explicit restore action.
create or replace function private.prevent_suspended_listing_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'active' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.user_id::text, 0)
    );
    if exists (
      select 1
      from public.user_moderation m
      where m.user_id = new.user_id
        and (
          m.status = 'permanently_banned'
          or (m.status = 'suspended' and m.suspended_until > pg_catalog.now())
        )
    ) then
      raise exception 'This account is restricted from publishing active listings'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists listings_block_suspended_activation on public.listings;
create trigger listings_block_suspended_activation
  before insert or update of status, user_id on public.listings
  for each row execute function private.prevent_suspended_listing_activation();

-- 7. One transactional database state transition. Auth bans are external and
-- are coordinated by the Edge Function with compensation on failure.
create or replace function public.apply_user_moderation(
  p_admin_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_reason text,
  p_duration_hours integer,
  p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_state public.user_moderation%rowtype;
  v_existing public.user_moderation_events%rowtype;
  v_has_state boolean := false;
  v_event_id uuid;
  v_suspension_event_id uuid;
  v_status text;
  v_expiry timestamptz;
  v_listing_ids uuid[] := array[]::uuid[];
  v_restore_ids uuid[] := array[]::uuid[];
  v_total_snapshots integer := 0;
  v_paused_count integer := 0;
  v_restored_count integer := 0;
  v_skipped_count integer := 0;
  v_notes text;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_admin_id is null or p_target_user_id is null or p_operation_id is null then
    raise exception 'Admin, target, and operation IDs are required' using errcode = '22023';
  end if;
  if p_action is null or p_action not in ('suspend','ban','restore') then
    raise exception 'Unsupported moderation action' using errcode = '22023';
  end if;
  if not exists (select 1 from public.admin_users a where a.user_id = p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_admin_id = p_target_user_id
     or exists (select 1 from public.admin_users a where a.user_id = p_target_user_id) then
    raise exception 'Administrator accounts cannot be moderated here' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_target_user_id::text, 0)
  );
  perform 1 from auth.users u where u.id = p_target_user_id for update;
  if not found then
    raise exception 'Target account was not found' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.user_moderation_events e
  where e.operation_id = p_operation_id and e.action <> 'operation_failed'
  limit 1;
  if found then
    if v_existing.target_user_id <> p_target_user_id or v_existing.action <> p_action then
      raise exception 'Operation ID was already used for a different action' using errcode = '23505';
    end if;
    return v_existing.details || jsonb_build_object(
      'ok', true, 'event_id', v_existing.id, 'idempotent', true
    );
  end if;

  select * into v_state
  from public.user_moderation m
  where m.user_id = p_target_user_id
  for update;
  v_has_state := found;

  if p_action in ('suspend','ban') then
    if v_has_state and v_state.status = 'permanently_banned' then
      raise exception 'This account is already permanently banned' using errcode = '23514';
    end if;
    if p_action = 'suspend' and v_has_state and v_state.status = 'suspended' then
      raise exception 'This account is already suspended' using errcode = '23514';
    end if;
    if pg_catalog.length(pg_catalog.btrim(coalesce(p_reason,''))) < 3 then
      raise exception 'A moderation reason of at least 3 characters is required' using errcode = '22023';
    end if;
    if p_action = 'suspend' and (p_duration_hours is null or p_duration_hours not in (24,168,720)) then
      raise exception 'Suspension duration must be 24, 168, or 720 hours' using errcode = '22023';
    end if;

    -- Lock the exact active listings before creating the snapshot.
    if p_action = 'ban' and v_has_state and v_state.status = 'suspended'
       and v_state.current_event_id is not null then
      select pg_catalog.count(*)::integer into v_paused_count
      from public.user_moderation_listing_snapshots s
      where s.suspension_event_id = v_state.current_event_id
        and s.restored_at is null;
      v_listing_ids := array[]::uuid[];
    else
      select coalesce(pg_catalog.array_agg(q.id), array[]::uuid[])
        into v_listing_ids
      from (
        select l.id
        from public.listings l
        where l.user_id = p_target_user_id and l.status = 'active'
        order by l.id
        for update
      ) q;
      v_paused_count := pg_catalog.cardinality(v_listing_ids);
    end if;

    v_event_id := pg_catalog.gen_random_uuid();
    v_status := case when p_action = 'ban' then 'permanently_banned' else 'suspended' end;
    v_expiry := case when p_action = 'suspend'
      then v_now + pg_catalog.make_interval(hours => p_duration_hours)
      else null end;

    insert into public.user_moderation_events (
      id, operation_id, target_user_id, admin_id, action, reason, details, created_at
    ) values (
      v_event_id, p_operation_id, p_target_user_id, p_admin_id, p_action,
      pg_catalog.btrim(p_reason),
      jsonb_build_object(
        'ok',true,'status',v_status,'event_id',v_event_id,
        'suspension_event_id',v_event_id,'suspended_until',v_expiry,
        'listings_paused',v_paused_count,'listings_restored',0,'listings_skipped',0,
        'message',case when p_action = 'ban' then 'Account permanently banned.' else 'Account suspended.' end,
        'operation_id',p_operation_id
      ),
      v_now
    );

    if p_action = 'ban' and v_has_state and v_state.status = 'suspended'
       and v_state.current_event_id is not null then
      v_suspension_event_id := v_state.current_event_id;
      insert into public.user_moderation_listing_snapshots (
        suspension_event_id, listing_id, seller_id, previous_status,
        paused_at, paused_updated_at
      )
      select v_event_id, s.listing_id, s.seller_id, s.previous_status,
             s.paused_at, s.paused_updated_at
      from public.user_moderation_listing_snapshots s
      where s.suspension_event_id = v_suspension_event_id
        and s.restored_at is null
      on conflict do nothing;
    else
      insert into public.user_moderation_listing_snapshots (
        suspension_event_id, listing_id, seller_id, previous_status
      )
      select v_event_id, unnest(v_listing_ids), p_target_user_id, 'active';
      update public.listings l
      set status = 'hidden'
      where l.id = any(v_listing_ids)
        and l.user_id = p_target_user_id
        and l.status = 'active';
      update public.user_moderation_listing_snapshots s
      set paused_updated_at = l.updated_at
      from public.listings l
      where s.suspension_event_id = v_event_id
        and s.listing_id = l.id;
    end if;

    insert into public.user_moderation (
      user_id,status,suspended_until,reason,updated_by,updated_at,current_event_id
    ) values (
      p_target_user_id,v_status,v_expiry,pg_catalog.btrim(p_reason),p_admin_id,v_now,v_event_id
    )
    on conflict (user_id) do update set
      status = excluded.status,
      suspended_until = excluded.suspended_until,
      reason = excluded.reason,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at,
      current_event_id = excluded.current_event_id;

    v_notes := case when p_action = 'ban'
      then 'Account permanently banned. Reason: ' || pg_catalog.btrim(p_reason)
      else pg_catalog.format('Account suspended for %s hours. Reason: %s',p_duration_hours,pg_catalog.btrim(p_reason))
    end;
    insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
    values (p_admin_id,p_target_user_id,
      case when p_action = 'ban' then 'account_banned' else 'account_suspended' end,
      v_notes);

    return jsonb_build_object(
      'ok',true,'status',v_status,'event_id',v_event_id,
      'suspension_event_id',v_event_id,'suspended_until',v_expiry,
      'listings_paused',v_paused_count,'listings_restored',0,'listings_skipped',0,
      'message',case when p_action = 'ban' then 'Account permanently banned.' else 'Account suspended.' end,
      'operation_id',p_operation_id
    );
  end if;

  -- Restore only the exact snapshots belonging to the current suspension/ban.
  if not v_has_state or v_state.status = 'active' or v_state.current_event_id is null then
    raise exception 'This account has no active moderation restriction' using errcode = '23514';
  end if;
  v_suspension_event_id := v_state.current_event_id;
  select pg_catalog.count(*)::integer into v_total_snapshots
  from public.user_moderation_listing_snapshots s
  where s.suspension_event_id = v_suspension_event_id
    and s.restored_at is null;

  select coalesce(pg_catalog.array_agg(q.listing_id), array[]::uuid[])
    into v_restore_ids
  from (
    select s.listing_id
    from public.user_moderation_listing_snapshots s
    join public.listings l on l.id = s.listing_id
    where s.suspension_event_id = v_suspension_event_id
      and s.restored_at is null
      and l.user_id = p_target_user_id
      and l.status = 'hidden'
      and l.updated_at is not distinct from s.paused_updated_at
      and (l.expires_at is null or l.expires_at > v_now)
    order by s.listing_id
    for update of s,l
  ) q;
  v_restored_count := pg_catalog.cardinality(v_restore_ids);
  v_skipped_count := GREATEST(v_total_snapshots - v_restored_count,0);

  v_event_id := pg_catalog.gen_random_uuid();
  insert into public.user_moderation_events (
    id,operation_id,target_user_id,admin_id,action,reason,suspension_event_id,details,created_at
  ) values (
    v_event_id,p_operation_id,p_target_user_id,p_admin_id,'restore',
    nullif(pg_catalog.btrim(coalesce(p_reason,'')),''),
    v_suspension_event_id,
    jsonb_build_object(
      'ok',true,'status','active','event_id',v_event_id,
      'suspension_event_id',v_suspension_event_id,'suspended_until',null,
      'listings_paused',0,'listings_restored',v_restored_count,'listings_skipped',v_skipped_count,
      'message',pg_catalog.format('Account restored. %s listings restored; %s skipped.',v_restored_count,v_skipped_count),
      'operation_id',p_operation_id
    ),
    v_now
  );

  -- Mark the account active before restoring listings; the activation trigger
  -- will therefore allow only this transactional restore operation.
  update public.user_moderation
  set status='active',suspended_until=null,reason=null,updated_by=p_admin_id,
      updated_at=v_now,current_event_id=null
  where user_id=p_target_user_id;

  update public.listings l
  set status='active'
  where l.id = any(v_restore_ids)
    and l.user_id = p_target_user_id
    and l.status = 'hidden'
    and l.updated_at = (
      select s.paused_updated_at
      from public.user_moderation_listing_snapshots s
      where s.suspension_event_id=v_suspension_event_id and s.listing_id=l.id
    )
    and (l.expires_at is null or l.expires_at > v_now);

  update public.user_moderation_listing_snapshots s
  set restored_at=v_now,
      restore_outcome=case
        when s.listing_id = any(v_restore_ids) then 'restored'
        when not exists (select 1 from public.listings l where l.id=s.listing_id) then 'missing'
        when exists (select 1 from public.listings l where l.id=s.listing_id and l.user_id<>p_target_user_id) then 'owner_changed'
        when exists (select 1 from public.listings l where l.id=s.listing_id and l.status<>'hidden') then 'status_changed'
        when exists (select 1 from public.listings l where l.id=s.listing_id and l.updated_at is distinct from s.paused_updated_at) then 'modified_after_pause'
        when exists (select 1 from public.listings l where l.id=s.listing_id and l.expires_at is not null and l.expires_at<=v_now) then 'expired'
        else 'skipped'
      end
  where s.suspension_event_id=v_suspension_event_id and s.restored_at is null;

  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (p_admin_id,p_target_user_id,'account_restored',
    pg_catalog.format('Account restored. Listings restored: %s; skipped: %s.',v_restored_count,v_skipped_count));

  return jsonb_build_object(
    'ok',true,'status','active','event_id',v_event_id,
    'suspension_event_id',v_suspension_event_id,'suspended_until',null,
    'listings_paused',0,'listings_restored',v_restored_count,'listings_skipped',v_skipped_count,
    'message',pg_catalog.format('Account restored. %s listings restored; %s skipped.',v_restored_count,v_skipped_count),
    'operation_id',p_operation_id
  );
end;
$function$;

-- Record failures separately without changing current moderation state.
create or replace function public.record_user_moderation_failure(
  p_admin_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_reason text,
  p_operation_id uuid,
  p_error_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.admin_users a where a.user_id=p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_target_user_id is null or p_operation_id is null then
    raise exception 'Target and operation IDs are required' using errcode = '22023';
  end if;
  insert into public.user_moderation_events(
    operation_id,target_user_id,admin_id,action,reason,details
  ) values (
    p_operation_id,p_target_user_id,p_admin_id,'operation_failed',
    nullif(pg_catalog.btrim(coalesce(p_reason,'')),''),
    jsonb_build_object('attempted_action',p_action,'error_code',left(coalesce(p_error_code,'unknown'),80))
  ) returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.apply_user_moderation(uuid,uuid,text,text,integer,uuid) from public, anon, authenticated;
revoke all on function public.record_user_moderation_failure(uuid,uuid,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.apply_user_moderation(uuid,uuid,text,text,integer,uuid) to service_role;
grant execute on function public.record_user_moderation_failure(uuid,uuid,text,text,uuid,text) to service_role;

commit;
