-- ARCHIVAL REFERENCE ONLY — NOT AN ACTIVE MIGRATION.
-- Original path: supabase/migrations/20261213000000_moderation_lock_recovery.sql
-- Historical source branch: feat/seller-trust-moderation
-- Original Git blob SHA: 1325389fa00a4bc408001c31004f0a952bcbb4d0
-- This file is intentionally outside supabase/migrations so Supabase CLI will not apply it.
-- Do not move into the active migration directory or execute against any environment
-- without production-clone rehearsal, migration-history reconciliation, and explicit approval.
--
-- Explicit, audited recovery for abandoned moderation operation locks.
-- Recovery must only be started after an administrator verifies that the
-- original Edge Function invocation is no longer running.

begin;

alter table public.user_moderation_operation_locks
  drop constraint if exists user_moderation_operation_locks_state_check;
alter table public.user_moderation_operation_locks
  add constraint user_moderation_operation_locks_state_check
  check (state in ('in_progress','needs_reconciliation','reconciling'));

alter table public.user_moderation_operation_locks
  add column if not exists reconciliation_admin_id uuid
  references auth.users(id) on delete restrict;

-- Serialize the lock-state check with recovery: the row lock is held until the
-- underlying moderation transaction commits or rolls back.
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
  v_result jsonb;
  v_lock public.user_moderation_operation_locks%rowtype;
begin
  select * into v_lock
  from public.user_moderation_operation_locks l
  where l.target_user_id=p_target_user_id
  for update;

  if not found
     or v_lock.operation_id is distinct from p_operation_id
     or v_lock.admin_id is distinct from p_admin_id
     or v_lock.action is distinct from p_action
     or v_lock.state <> 'in_progress' then
    raise exception 'A matching active moderation operation lock is required'
      using errcode = '55000';
  end if;

  select public.apply_user_moderation_unlocked(
    p_admin_id,p_target_user_id,p_action,p_reason,p_duration_hours,p_operation_id
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.list_user_moderation_operation_locks(p_admin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not exists (select 1 from public.admin_users a where a.user_id=p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'target_user_id',l.target_user_id,
        'operation_id',l.operation_id,
        'admin_id',l.admin_id,
        'action',l.action,
        'state',l.state,
        'acquired_at',l.acquired_at,
        'updated_at',l.updated_at,
        'last_error',l.last_error
      ) order by l.acquired_at
    ), '[]'::jsonb
  ) into v_result
  from public.user_moderation_operation_locks l;
  return v_result;
end;
$function$;

create or replace function public.begin_user_moderation_reconciliation(
  p_admin_id uuid,
  p_target_user_id uuid,
  p_operation_id uuid,
  p_confirm_no_active_request boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_lock public.user_moderation_operation_locks%rowtype;
begin
  if p_confirm_no_active_request is distinct from true then
    raise exception 'An explicit confirmation that the original request has stopped is required'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.admin_users a where a.user_id=p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_admin_id=p_target_user_id
     or exists (select 1 from public.admin_users a where a.user_id=p_target_user_id) then
    raise exception 'Administrator accounts cannot be reconciled here' using errcode = '42501';
  end if;

  update public.user_moderation_operation_locks
  set state='reconciling',
      reconciliation_admin_id=p_admin_id,
      updated_at=pg_catalog.now(),
      last_error='admin_reconciliation_started'
  where target_user_id=p_target_user_id
    and operation_id=p_operation_id
    and state in ('in_progress','needs_reconciliation')
  returning * into v_lock;

  if not found then
    raise exception 'The specified moderation lock was not found or is already being reconciled'
      using errcode = '55000';
  end if;

  return pg_catalog.jsonb_build_object(
    'target_user_id',v_lock.target_user_id,
    'operation_id',v_lock.operation_id,
    'action',v_lock.action,
    'state',v_lock.state
  );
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
      last_error=pg_catalog.left(coalesce(p_error,'unknown'),200)
  where target_user_id=p_target_user_id
    and operation_id=p_operation_id
    and (admin_id=p_admin_id or reconciliation_admin_id=p_admin_id);
  return found;
end;
$function$;

create or replace function public.finish_user_moderation_reconciliation(
  p_admin_id uuid,
  p_target_user_id uuid,
  p_operation_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (select 1 from public.admin_users a where a.user_id=p_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  delete from public.user_moderation_operation_locks
  where target_user_id=p_target_user_id
    and operation_id=p_operation_id
    and reconciliation_admin_id=p_admin_id
    and state='reconciling';
  return found;
end;
$function$;

revoke all on function public.list_user_moderation_operation_locks(uuid)
  from public,anon,authenticated;
revoke all on function public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)
  from public,anon,authenticated;
revoke all on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text)
  from public,anon,authenticated;
revoke all on function public.finish_user_moderation_reconciliation(uuid,uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.list_user_moderation_operation_locks(uuid) to service_role;
grant execute on function public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean) to service_role;
grant execute on function public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text) to service_role;
grant execute on function public.finish_user_moderation_reconciliation(uuid,uuid,uuid) to service_role;


-- 6. These SECURITY DEFINER functions are trigger/event-trigger entry points,
-- not browser RPC endpoints. Their triggers remain attached; callers must not
-- be able to invoke them directly through PostgREST or another SQL API.
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;
revoke all on function public.rls_auto_enable() from public, anon, authenticated, service_role;
revoke all on function public.sync_profile_phone_verification() from public, anon, authenticated, service_role;
revoke all on function public.sync_seller_identity_verification() from public, anon, authenticated, service_role;

commit;
