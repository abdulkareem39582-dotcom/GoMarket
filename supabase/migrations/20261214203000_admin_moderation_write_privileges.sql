-- Restrict browser-side moderation writes to the atomic admin RPCs.
-- Preserve user report submission and seller verification request submission.

begin;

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
