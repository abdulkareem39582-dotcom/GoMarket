-- Keep service-role reconciliation audit writes behind a narrow,
-- state-checked RPC now that direct admin_audit_logs writes are revoked.

begin;

create or replace function public.service_record_moderation_reconciliation_audit(
  p_admin_id uuid,
  p_target_user_id uuid,
  p_operation_id uuid,
  p_database_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_admin_id is null or p_target_user_id is null or p_operation_id is null then
    raise exception 'Admin, target, and operation IDs are required'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.admin_users a where a.user_id = p_admin_id
  ) then
    raise exception 'Administrator grant is no longer valid'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_moderation_operation_locks l
    where l.target_user_id = p_target_user_id
      and l.operation_id = p_operation_id
      and l.reconciliation_admin_id = p_admin_id
      and l.state = 'reconciling'
  ) then
    raise exception 'A matching active reconciliation lock is required'
      using errcode = '55000';
  end if;

  insert into public.admin_audit_logs(
    admin_id, target_user_id, action, notes
  )
  values (
    p_admin_id,
    p_target_user_id,
    'moderation_lock_reconciled',
    pg_catalog.format(
      'Recovered moderation operation %s; Auth ban state reconciled to database status %s.',
      p_operation_id,
      pg_catalog.left(pg_catalog.coalesce(p_database_status, 'active'), 40)
    )
  );

  return pg_catalog.jsonb_build_object(
    'operation_id', p_operation_id,
    'audit_recorded', true
  );
end;
$function$;

revoke all on function public.service_record_moderation_reconciliation_audit(uuid,uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.service_record_moderation_reconciliation_audit(uuid,uuid,uuid,text)
  to service_role;

commit;
