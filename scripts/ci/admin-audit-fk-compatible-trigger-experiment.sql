-- Disposable PostgreSQL CI experiment only; NOT a production migration.
-- Test a narrow exception for nested FK ON DELETE SET NULL updates while still
-- rejecting direct audit-row UPDATE/DELETE operations.

begin;

create or replace function private.reject_admin_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if pg_catalog.pg_trigger_depth() > 1
     and new.id is not distinct from old.id
     and new.admin_id is not distinct from old.admin_id
     and new.action is not distinct from old.action
     and new.notes is not distinct from old.notes
     and new.created_at is not distinct from old.created_at
     and (
       new.report_id is null
       or new.report_id is not distinct from old.report_id
     )
     and (
       new.target_user_id is null
       or new.target_user_id is not distinct from old.target_user_id
     )
     and (
       new.report_id is distinct from old.report_id
       or new.target_user_id is distinct from old.target_user_id
     ) then
    return new;
  end if;

  raise exception 'Admin audit logs are append-only'
    using errcode = '42501';
end;
$function$;

set local session_replication_role = replica;
insert into auth.users (id, email) values
  ('91000000-0000-4000-8000-000000000001', 'ci-audit-fk-admin@example.invalid'),
  ('91000000-0000-4000-8000-000000000002', 'ci-audit-fk-reporter@example.invalid'),
  ('91000000-0000-4000-8000-000000000003', 'ci-audit-fk-target@example.invalid');
set local session_replication_role = origin;
set local request.jwt.claim.sub = '91000000-0000-4000-8000-000000000002';

insert into public.user_reports (id, reporter_id, reported_user_id, reason)
values (
  '91000000-0000-4000-8000-000000000010',
  '91000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000003',
  'Disposable CI FK-compatible trigger experiment'
);

insert into public.admin_audit_logs (
  id, admin_id, report_id, target_user_id, action, notes
) values (
  '91000000-0000-4000-8000-000000000020',
  '91000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000010',
  '91000000-0000-4000-8000-000000000003',
  'warning_recorded',
  'Disposable CI only'
);

do $assertion$
declare
  v_update_blocked boolean := false;
  v_delete_blocked boolean := false;
begin
  begin
    update public.admin_audit_logs
    set notes = 'tampered'
    where id = '91000000-0000-4000-8000-000000000020';
  exception when sqlstate '42501' then
    if sqlerrm not like 'Admin audit logs are append-only%' then raise; end if;
    v_update_blocked := true;
  end;

  if not v_update_blocked then
    raise exception 'Direct audit UPDATE unexpectedly succeeded';
  end if;

  begin
    delete from public.admin_audit_logs
    where id = '91000000-0000-4000-8000-000000000020';
  exception when sqlstate '42501' then
    if sqlerrm not like 'Admin audit logs are append-only%' then raise; end if;
    v_delete_blocked := true;
  end;

  if not v_delete_blocked then
    raise exception 'Direct audit DELETE unexpectedly succeeded';
  end if;

  delete from public.user_reports
  where id = '91000000-0000-4000-8000-000000000010';

  if not exists (
    select 1 from public.admin_audit_logs
    where id = '91000000-0000-4000-8000-000000000020'
      and report_id is null
      and target_user_id = '91000000-0000-4000-8000-000000000003'
      and notes = 'Disposable CI only'
  ) then
    raise exception 'Report FK nullification did not preserve the immutable audit row';
  end if;

  delete from auth.users
  where id = '91000000-0000-4000-8000-000000000003';

  if not exists (
    select 1 from public.admin_audit_logs
    where id = '91000000-0000-4000-8000-000000000020'
      and report_id is null
      and target_user_id is null
      and notes = 'Disposable CI only'
  ) then
    raise exception 'Target-user FK nullification did not preserve the immutable audit row';
  end if;
end;
$assertion$;

-- The enclosing transaction rolls back the function experiment and all synthetic rows.
rollback;
