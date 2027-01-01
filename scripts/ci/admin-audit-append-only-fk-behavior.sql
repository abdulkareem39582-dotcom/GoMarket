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
begin
  -- Permit only FK-driven nullification after the referenced parent is gone.
  -- The audit event and all non-FK fields must remain immutable.
  delete from public.user_reports
  where id = '90000000-0000-4000-8000-000000000010';

  if exists (
    select 1 from public.user_reports
    where id = '90000000-0000-4000-8000-000000000010'
  ) or not exists (
    select 1 from public.admin_audit_logs
    where id = '90000000-0000-4000-8000-000000000020'
      and report_id is null
      and target_user_id = '90000000-0000-4000-8000-000000000003'
      and notes = 'Disposable CI only'
  ) then
    raise exception 'Report FK nullification did not preserve the immutable audit row';
  end if;

  delete from auth.users
  where id = '90000000-0000-4000-8000-000000000003';

  if exists (
    select 1 from auth.users
    where id = '90000000-0000-4000-8000-000000000003'
  ) or not exists (
    select 1 from public.admin_audit_logs
    where id = '90000000-0000-4000-8000-000000000020'
      and report_id is null
      and target_user_id is null
      and notes = 'Disposable CI only'
  ) then
    raise exception 'Target-user FK nullification did not preserve the immutable audit row';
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
