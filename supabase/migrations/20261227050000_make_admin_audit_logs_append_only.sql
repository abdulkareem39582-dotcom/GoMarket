-- Make administrative audit records append-only and remove browser write access.
-- SECURITY DEFINER admin RPCs owned by postgres continue to append audit events.
begin;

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

alter function private.reject_admin_audit_mutation() owner to postgres;
revoke all on function private.reject_admin_audit_mutation()
  from public, anon, authenticated, service_role;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
before update or delete on public.admin_audit_logs
for each row execute function private.reject_admin_audit_mutation();

revoke insert, update, delete
  on table public.admin_audit_logs
  from public, anon, authenticated;

-- Remove legacy column-level grants that survive table-level revokes.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'admin_audit_logs'
      and privilege_type in ('INSERT', 'UPDATE')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.admin_audit_logs from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.admin_audit_logs from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

drop policy if exists "Admins can create moderation audit logs"
  on public.admin_audit_logs;

commit;
