-- Make the admin audit log append-only and remove direct API writes.
-- SECURITY DEFINER moderation RPCs remain the trusted write path.

begin;

alter table public.admin_audit_logs enable row level security;

-- Keep the admin dashboard's RLS-filtered SELECT path, but remove all direct
-- API mutations. The RPCs execute as their trusted owner.
revoke all privileges on table public.admin_audit_logs
  from public, anon, authenticated, service_role;
grant select on table public.admin_audit_logs to authenticated;

drop policy if exists "Admins can create moderation audit logs"
  on public.admin_audit_logs;
drop policy if exists "Admins can view moderation audit logs"
  on public.admin_audit_logs;

create policy "Admins can view moderation audit logs"
  on public.admin_audit_logs
  for select to authenticated
  using (exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  ));

create or replace function private.reject_admin_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Admin audit logs are append-only'
    using errcode = '42501';
end;
$function$;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function private.reject_admin_audit_mutation();

create or replace function public.admin_record_report_evidence_view(
  p_report_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_report_id is null then
    raise exception 'A report ID is required'
      using errcode = '22023';
  end if;

  select * into v_report
  from public.user_reports r
  where r.id = p_report_id
  for update;

  if not found then
    raise exception 'User report was not found'
      using errcode = 'P0002';
  end if;

  insert into public.admin_audit_logs(
    admin_id, report_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    v_report.id,
    v_report.reported_user_id,
    'report_evidence_viewed',
    pg_catalog.format('Admin opened chat evidence for report %s.', v_report.id)
  );

  return pg_catalog.jsonb_build_object(
    'report_id', v_report.id,
    'action', 'report_evidence_viewed'
  );
end;
$function$;

revoke all on function public.admin_record_report_evidence_view(uuid)
  from public, anon, service_role;
grant execute on function public.admin_record_report_evidence_view(uuid)
  to authenticated;

commit;
