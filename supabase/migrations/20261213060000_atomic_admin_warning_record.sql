-- Record admin warnings against user reports through an authenticated,
-- server-verified transaction rather than direct browser audit-log inserts.

begin;

create or replace function public.admin_record_user_warning(
  p_report_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')), '');
begin
  if v_admin_id is null
     or not exists (
       select 1 from public.admin_users a where a.user_id = v_admin_id
     ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_report_id is null or pg_catalog.length(coalesce(v_notes,'')) > 1000 then
    raise exception 'A valid report and note are required'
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
    'warning_recorded',
    coalesce(v_notes, 'Warning recorded for review')
  );

  return pg_catalog.jsonb_build_object(
    'report_id', v_report.id,
    'target_user_id', v_report.reported_user_id,
    'action', 'warning_recorded'
  );
end;
$function$;

revoke all on function public.admin_record_user_warning(uuid,text)
  from public, anon, service_role;
grant execute on function public.admin_record_user_warning(uuid,text)
  to authenticated;

commit;
