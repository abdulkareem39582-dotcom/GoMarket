-- Disposable PostgreSQL CI only. Demonstrates the interaction between the
-- append-only admin_audit_logs trigger and existing ON DELETE SET NULL foreign keys.
-- This is a compatibility diagnostic, not desired product behavior or a production script.

begin;

-- Avoid creating profile rows through the Auth insert trigger for these synthetic users.
set local session_replication_role = replica;
insert into auth.users (id, email) values
  ('90000000-0000-4000-8000-000000000001', 'ci-audit-admin@example.invalid'),
  ('90000000-0000-4000-8000-000000000002', 'ci-audit-reporter@example.invalid'),
  ('90000000-0000-4000-8000-000000000003', 'ci-audit-target@example.invalid');
set local session_replication_role = origin;
set local request.jwt.claim.sub = '90000000-0000-4000-8000-000000000002';

insert into public.user_reports (
  id, reporter_id, reported_user_id, reason
) values (
  '90000000-0000-4000-8000-000000000010',
  '90000000-0000-4000-8000-000000000002',
  '90000000-0000-4000-8000-000000000003',
  'Disposable CI audit foreign-key behavior check'
);

insert into public.admin_audit_logs (
  id, admin_id, report_id, target_user_id, action, notes
) values (
  '90000000-0000-4000-8000-000000000020',
  '90000000-0000-4000-8000-000000000001',
  '90000000-0000-4000-8000-000000000010',
  '90000000-0000-4000-8000-000000000003',
  'warning_recorded',
  'Disposable CI only'
);

do $assertion$
declare
  v_report_delete_blocked boolean := false;
  v_target_delete_blocked boolean := false;
begin
  begin
    delete from public.user_reports
    where id = '90000000-0000-4000-8000-000000000010';
  exception when sqlstate '42501' then
    if sqlerrm not like 'Admin audit logs are append-only%' then
      raise;
    end if;
    v_report_delete_blocked := true;
  end;

  if not v_report_delete_blocked then
    raise exception 'Deleting a report unexpectedly succeeded despite the audit ON DELETE SET NULL reference';
  end if;

  if not exists (
    select 1 from public.user_reports
    where id = '90000000-0000-4000-8000-000000000010'
  ) or not exists (
    select 1 from public.admin_audit_logs
    where id = '90000000-0000-4000-8000-000000000020'
      and report_id = '90000000-0000-4000-8000-000000000010'
  ) then
    raise exception 'Failed report deletion changed the report/audit rows unexpectedly';
  end if;

  begin
    delete from auth.users
    where id = '90000000-0000-4000-8000-000000000003';
  exception when sqlstate '42501' then
    if sqlerrm not like 'Admin audit logs are append-only%' then
      raise;
    end if;
    v_target_delete_blocked := true;
  end;

  if not v_target_delete_blocked then
    raise exception 'Deleting a target user unexpectedly succeeded despite the audit ON DELETE SET NULL reference';
  end if;

  if not exists (
    select 1 from auth.users
    where id = '90000000-0000-4000-8000-000000000003'
  ) or not exists (
    select 1 from public.admin_audit_logs
    where id = '90000000-0000-4000-8000-000000000020'
      and target_user_id = '90000000-0000-4000-8000-000000000003'
  ) then
    raise exception 'Failed target-user deletion changed the user/audit rows unexpectedly';
  end if;
end;
$assertion$;

-- Remove only synthetic rows; disable triggers/FK actions in this disposable database.
set local session_replication_role = replica;
delete from public.admin_audit_logs
where id = '90000000-0000-4000-8000-000000000020';
delete from public.user_reports
where id = '90000000-0000-4000-8000-000000000010';
delete from private.report_rate_limit_events
where user_id in (
  '90000000-0000-4000-8000-000000000001',
  '90000000-0000-4000-8000-000000000002',
  '90000000-0000-4000-8000-000000000003'
);
delete from auth.users
where id in (
  '90000000-0000-4000-8000-000000000001',
  '90000000-0000-4000-8000-000000000002',
  '90000000-0000-4000-8000-000000000003'
);
set local session_replication_role = origin;

commit;
