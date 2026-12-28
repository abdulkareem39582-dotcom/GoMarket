-- ARCHIVAL REFERENCE ONLY — NOT AN ACTIVE MIGRATION.
-- Original path: supabase/migrations/20261211000000_moderation_operation_lock.sql
-- Historical source branch: feat/seller-trust-moderation
-- Original Git blob SHA: 9627e466cf157b3049e1524fd6f47dc9b568b2bc
-- This file is intentionally outside supabase/migrations so Supabase CLI will not apply it.
-- Do not move into the active migration directory or execute against any environment
-- without production-clone rehearsal, migration-history reconciliation, and explicit approval.
--
-- Serialize each seller's cross-system Auth + database moderation operation.
-- A lock is deliberately non-expiring: an abandoned operation blocks later
-- moderation until an operator reconciles Auth and database state.

begin;

create table public.user_moderation_operation_locks (
  target_user_id uuid primary key references auth.users(id) on delete restrict,
  operation_id uuid not null unique,
  admin_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('suspend','ban','restore')),
  state text not null default 'in_progress'
    check (state in ('in_progress','needs_reconciliation')),
  acquired_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  last_error text
);

alter table public.user_moderation_operation_locks enable row level security;
revoke all on public.user_moderation_operation_locks from public, anon, authenticated, service_role;

create or replace function public.acquire_user_moderation_lock(
  p_admin_id uuid, p_target_user_id uuid, p_action text, p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inserted integer;
  v_existing public.user_moderation_operation_locks%rowtype;
begin
  if p_admin_id is null or p_target_user_id is null or p_operation_id is null
     or p_action is null or p_action not in ('suspend','ban','restore') then
    raise exception 'Valid admin, target, action, and operation IDs are required'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.admin_users a where a.user_id=p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_admin_id=p_target_user_id
     or exists (select 1 from public.admin_users a where a.user_id=p_target_user_id) then
    raise exception 'Administrator accounts cannot be moderated here' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id=p_target_user_id) then
    raise exception 'Target account was not found' using errcode = 'P0002';
  end if;

  insert into public.user_moderation_operation_locks(
    target_user_id,operation_id,admin_id,action,state
  ) values (p_target_user_id,p_operation_id,p_admin_id,p_action,'in_progress')
  on conflict (target_user_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted=1 then
    return jsonb_build_object('acquired',true,'state','in_progress');
  end if;

  select * into v_existing
  from public.user_moderation_operation_locks
  where target_user_id=p_target_user_id;
  return jsonb_build_object(
    'acquired',false,'state',v_existing.state,
    'operation_id',v_existing.operation_id,
    'action',v_existing.action
  );
end;
$function$;

create or replace function public.release_user_moderation_lock(
  p_admin_id uuid, p_target_user_id uuid, p_operation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  delete from public.user_moderation_operation_locks
  where target_user_id=p_target_user_id
    and operation_id=p_operation_id
    and admin_id=p_admin_id
    and state='in_progress';
  return found;
end;
$function$;

create or replace function public.mark_user_moderation_reconciliation(
  p_admin_id uuid, p_target_user_id uuid, p_operation_id uuid, p_error text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.user_moderation_operation_locks
  set state='needs_reconciliation',
      updated_at=pg_catalog.now(),
      last_error=pg_catalog.left(pg_catalog.coalesce(p_error,'unknown'),200)
  where target_user_id=p_target_user_id
    and operation_id=p_operation_id
    and admin_id=p_admin_id;
  return found;
end;
$function$;

revoke all on function public.acquire_user_moderation_lock(uuid,uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.release_user_moderation_lock(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.acquire_user_moderation_lock(uuid,uuid,text,uuid) to service_role;
grant execute on function public.release_user_moderation_lock(uuid,uuid,uuid) to service_role;
grant execute on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text) to service_role;

-- Wrap the existing transactional transition so it cannot be invoked without
-- the matching cross-system lock. The old implementation remains private to
-- this wrapper and keeps its existing transactional/advisory locking.
alter function public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)
  rename to apply_user_moderation_unlocked;

revoke all on function public.apply_user_moderation_unlocked(uuid,uuid,text,text,integer,uuid)
  from public,anon,authenticated,service_role;

create function public.apply_user_moderation(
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
  v_result jsonb;
begin
  if not exists (
    select 1 from public.user_moderation_operation_locks l
    where l.target_user_id=p_target_user_id
      and l.operation_id=p_operation_id
      and l.admin_id=p_admin_id
      and l.action=p_action
      and l.state='in_progress'
  ) then
    raise exception 'A matching active moderation operation lock is required'
      using errcode = '55000';
  end if;

  select public.apply_user_moderation_unlocked(
    p_admin_id,p_target_user_id,p_action,p_reason,p_duration_hours,p_operation_id
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)
  from public,anon,authenticated;
grant execute on function public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)
  to service_role;

commit;
