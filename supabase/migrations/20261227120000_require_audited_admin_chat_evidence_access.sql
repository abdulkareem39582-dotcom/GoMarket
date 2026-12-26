-- Restore audited, time-limited administrator access to private chat evidence.
-- Participants retain their existing RLS access; admins must explicitly open
-- a report's evidence through the audit RPC before SELECT access is granted.
begin;

create or replace function public.admin_record_report_evidence_view(p_report_id uuid)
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
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_report_id is null then
    raise exception 'A report ID is required' using errcode = '22023';
  end if;

  select * into v_report
  from public.user_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'User report was not found' using errcode = 'P0002';
  end if;

  if v_report.conversation_id is null then
    raise exception 'This report has no associated conversation evidence'
      using errcode = '22023';
  end if;

  insert into public.admin_audit_logs (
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

alter function public.admin_record_report_evidence_view(uuid) owner to postgres;
revoke all on function public.admin_record_report_evidence_view(uuid)
  from public, anon, service_role;
grant execute on function public.admin_record_report_evidence_view(uuid)
  to authenticated;

drop policy if exists "Admins can investigate reported conversations"
  on public.conversations;
create policy "Admins can investigate audited reported conversations"
  on public.conversations
  for select
  to authenticated
  using (
    exists (
      select 1 from public.admin_users a
      where a.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.user_reports r
      join public.admin_audit_logs audit on audit.report_id = r.id
      where r.conversation_id = conversations.id
        and audit.admin_id = (select auth.uid())
        and audit.action = 'report_evidence_viewed'
        and audit.created_at >= now() - interval '10 minutes'
    )
  );

drop policy if exists "Admins can review reported chat evidence"
  on public.messages;
create policy "Admins can review audited reported chat evidence"
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1 from public.admin_users a
      where a.user_id = (select auth.uid())
    )
    and exists (
      select 1
      from public.user_reports r
      join public.admin_audit_logs audit on audit.report_id = r.id
      where r.conversation_id = messages.conversation_id
        and audit.admin_id = (select auth.uid())
        and audit.action = 'report_evidence_viewed'
        and audit.created_at >= now() - interval '10 minutes'
    )
  );

commit;
