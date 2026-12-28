-- ARCHIVAL REFERENCE ONLY — NOT AN ACTIVE MIGRATION.
-- Original path: supabase/migrations/20261213130000_require_stale_moderation_lock_for_recovery.sql
-- Historical source branch: feat/seller-trust-moderation
-- Original Git blob SHA: 241efe069db3baa4aae33630b5dea599f7df137c
-- This file is intentionally outside supabase/migrations so Supabase CLI will not apply it.
-- Do not move into the active migration directory or execute against any environment
-- without production-clone rehearsal, migration-history reconciliation, and explicit approval.
--
-- Do not let manual recovery race an Edge Function invocation that may
-- still be active. Supabase's Free Edge Function request/worker limits are
-- 150 seconds; require a 30-second safety margin beyond that window.
-- The dashboard confirmation remains required as an additional human check.

begin;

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
    and acquired_at <= pg_catalog.now() - interval '180 seconds'
  returning * into v_lock;

  if not found then
    raise exception 'The moderation lock is missing, too new, or already being reconciled. Wait at least 3 minutes after the original operation started, then refresh and retry.'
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

revoke all on function public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)
  to service_role;

commit;
