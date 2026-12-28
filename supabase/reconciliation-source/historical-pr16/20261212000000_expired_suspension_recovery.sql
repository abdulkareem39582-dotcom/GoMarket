-- ARCHIVAL REFERENCE ONLY — NOT AN ACTIVE MIGRATION.
-- Original path: supabase/migrations/20261212000000_expired_suspension_recovery.sql
-- Historical source branch: feat/seller-trust-moderation
-- Original Git blob SHA: c05f5bd6f57fd30089d6bacc8095014f2461c9f8
-- This file is intentionally outside supabase/migrations so Supabase CLI will not apply it.
-- Do not move into the active migration directory or execute against any environment
-- without production-clone rehearsal, migration-history reconciliation, and explicit approval.
--
-- Preserve listing restoration history when a temporary suspension expires
-- and the seller is suspended again. This is additive and does not touch data.
begin;

create or replace function public.apply_user_moderation_unlocked(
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
    if p_action = 'suspend' and v_has_state and v_state.status = 'suspended'
       and v_state.suspended_until > v_now then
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
       and v_state.suspended_until > v_now and v_state.current_event_id is not null then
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

    if v_has_state and v_state.status = 'suspended'
       and v_state.suspended_until <= v_now and v_state.current_event_id is not null
       and p_action in ('suspend','ban') then
      select pg_catalog.count(*)::integer into v_total_snapshots
      from public.user_moderation_listing_snapshots s
      where s.suspension_event_id = v_state.current_event_id
        and s.restored_at is null;
      select pg_catalog.count(*)::integer into v_paused_count
      from pg_catalog.unnest(v_listing_ids) as active(listing_id)
      where not exists (
        select 1 from public.user_moderation_listing_snapshots prior
        where prior.suspension_event_id = v_state.current_event_id
          and prior.listing_id = active.listing_id
          and prior.restored_at is null
      );
      v_paused_count := v_paused_count + v_total_snapshots;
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
       and v_state.suspended_until > v_now and v_state.current_event_id is not null then
      -- A permanent ban during an active suspension inherits every unresolved snapshot.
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
    elsif v_has_state and v_state.status = 'suspended'
       and v_state.suspended_until <= v_now and v_state.current_event_id is not null
       and p_action in ('suspend','ban') then
      -- Carry unresolved old listings forward, and capture listings created
      -- after the prior suspension expired before replacing current_event_id.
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

      insert into public.user_moderation_listing_snapshots (
        suspension_event_id, listing_id, seller_id, previous_status
      )
      select v_event_id, unnest(v_listing_ids), p_target_user_id, 'active'
      on conflict do nothing;
      update public.listings l
      set status = 'hidden'
      where l.id = any(v_listing_ids)
        and l.user_id = p_target_user_id
        and l.status = 'active';
      update public.user_moderation_listing_snapshots s
      set paused_updated_at = l.updated_at
      from public.listings l
      where s.suspension_event_id = v_event_id
        and s.listing_id = l.id
        and s.listing_id = any(v_listing_ids)
        and not exists (
          select 1 from public.user_moderation_listing_snapshots prior
          where prior.suspension_event_id = v_suspension_event_id
            and prior.listing_id = s.listing_id
            and prior.restored_at is null
        );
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

create index if not exists user_moderation_operation_locks_admin_id_idx
  on public.user_moderation_operation_locks (admin_id);

commit;
