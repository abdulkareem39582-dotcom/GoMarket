-- Restrict browser-side moderation writes to the atomic admin RPCs.
-- Preserve user report submission and seller verification request submission.

begin;

alter table public.admin_audit_logs enable row level security;

-- These tables have no anonymous use case. Keep service-role processing intact.
revoke all privileges on table public.listing_risk_flags from anon;
revoke all privileges on table public.support_tickets from anon;

-- Authenticated users may submit and read reports/tickets under RLS, but must
-- not create/delete internal risk flags or delete support tickets.
revoke insert, delete on table public.listing_risk_flags from authenticated;
revoke delete on table public.support_tickets from authenticated;

-- Reports are submitted once and managed by the moderation workflow.
revoke delete on table public.user_reports from public, anon, authenticated;
revoke delete on table public.listing_reports from public, anon, authenticated;

revoke update on table public.user_reports from public, anon, authenticated;
revoke update (status) on table public.user_reports from public, anon, authenticated;

revoke update on table public.listing_reports from public, anon, authenticated;
revoke update (status) on table public.listing_reports from public, anon, authenticated;

revoke update on table public.listing_risk_flags from public, anon, authenticated;
revoke update (status, reviewed_at, reviewed_by, review_note)
  on table public.listing_risk_flags from public, anon, authenticated;

revoke update on table public.support_tickets from public, anon, authenticated;
revoke update (status, admin_reply, updated_at)
  on table public.support_tickets from public, anon, authenticated;

alter table public.seller_verification_requests enable row level security;
revoke all privileges on table public.seller_verification_requests
  from public, anon, authenticated;
grant select on table public.seller_verification_requests to authenticated;
revoke insert (status, reviewed_at, reviewed_by, admin_note)
  on table public.seller_verification_requests from public, anon, authenticated;
grant insert (user_id, document_path, document_type)
  on table public.seller_verification_requests to authenticated;
revoke update (status, reviewed_at, reviewed_by, admin_note, document_path)
  on table public.seller_verification_requests from public, anon, authenticated;

-- Browser clients may read admin audit entries under the existing admin-only
-- SELECT policy, but all writes must go through SECURITY DEFINER RPCs.
revoke insert, update, delete on table public.admin_audit_logs
  from public, anon, authenticated;
revoke truncate on table public.admin_audit_logs
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level grants. Remove any
-- previously granted column writes for the browser roles as well.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct table_name, column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in (
        'user_reports',
        'listing_reports',
        'listing_risk_flags',
        'support_tickets',
        'seller_verification_requests',
        'admin_audit_logs'
      )
      and (
        privilege_type = 'UPDATE'
        or (
          privilege_type = 'INSERT'
          and table_name in ('listing_risk_flags', 'seller_verification_requests', 'admin_audit_logs')
        )
      )
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.%I from PUBLIC',
        v_grant.privilege_type, v_grant.column_name, v_grant.table_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.%I from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.table_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Restore only the seller-facing submission and read privileges.
grant select on table public.seller_verification_requests to authenticated;
grant insert (user_id, document_path, document_type)
  on table public.seller_verification_requests to authenticated;

grant select on table public.admin_audit_logs to authenticated;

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

commit;
