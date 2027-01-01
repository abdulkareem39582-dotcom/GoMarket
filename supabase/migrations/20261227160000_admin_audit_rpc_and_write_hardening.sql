-- Forward-only consolidation of audited administrator RPCs and browser write boundaries.
-- Review against the restored production clone before any application.
-- Consolidated from supabase/migrations/20261214200000_atomic_admin_moderation_decisions.sql
-- Atomic admin moderation decisions and audit events.
-- These RPCs derive the actor from auth.uid(); clients cannot choose an admin ID.

create or replace function public.admin_update_user_report(p_report_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null or p_status is null or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;
  select * into v_report from public.user_reports where id = p_report_id for update;
  if not found then raise exception 'User report was not found' using errcode = 'P0002'; end if;
  update public.user_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,report_id,target_user_id,action,notes)
  values (v_admin_id,p_report_id,v_report.reported_user_id,
    case when p_status='resolved' then 'report_resolved' when p_status='dismissed' then 'report_dismissed' else 'report_marked_reviewing' end,
    pg_catalog.format('User report %s marked %s.',p_report_id,p_status));
  return pg_catalog.jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

create or replace function public.admin_update_listing_report(p_report_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.listing_reports%rowtype;
  v_seller_id uuid;
  v_title text;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null or p_status is null or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid listing report status' using errcode = '22023';
  end if;
  select * into v_report from public.listing_reports where id = p_report_id for update;
  if not found then raise exception 'Listing report was not found' using errcode = 'P0002'; end if;
  select l.user_id,l.title into v_seller_id,v_title from public.listings l where l.id = v_report.listing_id;
  update public.listing_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_seller_id,
    case when p_status='resolved' then 'listing_report_resolved' when p_status='dismissed' then 'listing_report_dismissed' else 'listing_report_marked_reviewing' end,
    pg_catalog.format('Listing report %s for "%s" marked %s. Reason: %s. %s',p_report_id,coalesce(v_title,'deleted listing'),p_status,v_report.reason,coalesce(v_report.details,'')));
  return pg_catalog.jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

create or replace function public.admin_review_listing_risk_flag(p_flag_id uuid,p_status text,p_review_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_flag public.listing_risk_flags%rowtype;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_review_note,'')),'');
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_flag_id is null or p_status is null or p_status not in ('reviewed','dismissed') or pg_catalog.length(coalesce(p_review_note,'')) > 1000 then
    raise exception 'Invalid risk flag decision or note' using errcode = '22023';
  end if;
  select * into v_flag from public.listing_risk_flags where id = p_flag_id for update;
  if not found then raise exception 'Risk flag was not found' using errcode = 'P0002'; end if;
  update public.listing_risk_flags set status=p_status,reviewed_at=pg_catalog.now(),reviewed_by=v_admin_id,review_note=v_note where id=p_flag_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_flag.seller_id,case when p_status='dismissed' then 'listing_risk_dismissed' else 'listing_risk_reviewed' end,
    pg_catalog.format('Risk flag %s (%s) for listing %s: %s',p_flag_id,v_flag.signal,v_flag.listing_id,coalesce(v_note,p_status)));
  return pg_catalog.jsonb_build_object('flag_id',p_flag_id,'status',p_status);
end;
$function$;

create or replace function public.admin_review_seller_verification(p_request_id uuid,p_status text,p_admin_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_admin_note,'')),'');
  v_action text;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_request_id is null or p_status is null or p_status not in ('approved','rejected')
     or (p_status='rejected' and v_note is null) or pg_catalog.length(coalesce(v_note,'')) > 1000 then
    raise exception 'A valid verification decision and note are required' using errcode = '22023';
  end if;
  select * into v_request from public.seller_verification_requests where id=p_request_id for update;
  if not found then raise exception 'Verification request was not found' using errcode = 'P0002'; end if;
  if v_request.status <> 'pending' then raise exception 'Only pending verification requests can be reviewed' using errcode = '23514'; end if;
  v_action := case when p_status='approved' then 'seller_identity_verified' else 'seller_identity_verification_rejected' end;
  update public.seller_verification_requests set status=p_status,reviewed_at=pg_catalog.now(),reviewed_by=v_admin_id,admin_note=v_note where id=p_request_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_request.user_id,v_action,coalesce(v_note,'Seller identity verification approved.'));
  return pg_catalog.jsonb_build_object('request_id',p_request_id,'user_id',v_request.user_id,'status',p_status,'document_path',v_request.document_path,'action',v_action);
end;
$function$;

create or replace function public.admin_clear_seller_verification_document(p_request_id uuid,p_expected_document_path text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_request_id is null or p_expected_document_path is null or pg_catalog.length(p_expected_document_path)=0 then
    raise exception 'A request ID and document path are required' using errcode = '22023';
  end if;
  select * into v_request from public.seller_verification_requests where id=p_request_id for update;
  if not found then raise exception 'Seller verification request was not found' using errcode = 'P0002'; end if;
  if v_request.status not in ('approved','rejected') or v_request.document_path is distinct from p_expected_document_path then
    raise exception 'The reviewed document reference has changed' using errcode = '40001';
  end if;
  update public.seller_verification_requests set document_path=null where id=p_request_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_request.user_id,'seller_verification_document_deleted',pg_catalog.format('Removed reviewed verification document for request %s.',p_request_id));
  return pg_catalog.jsonb_build_object('request_id',p_request_id,'document_path_cleared',true);
end;
$function$;

create or replace function public.admin_moderate_listing(p_listing_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_details jsonb;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id=v_admin_id) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;
  if p_listing_id is null or p_status is null or p_status not in ('hidden','active') then
    raise exception 'A listing ID and supported moderation status are required' using errcode='22023';
  end if;
  select * into v_listing from public.listings where id=p_listing_id for update;
  if not found then raise exception 'Listing was not found' using errcode='P0002'; end if;
  if p_status='hidden' and v_listing.status <> 'active' then
    raise exception 'Only active listings can be hidden by moderation' using errcode='23514';
  end if;
  if p_status='active' then
    if v_listing.status <> 'hidden' then raise exception 'Only hidden listings can be restored' using errcode='23514'; end if;
    if v_listing.expires_at is not null and v_listing.expires_at <= pg_catalog.now() then
      raise exception 'Expired listings cannot be restored' using errcode='23514';
    end if;
  end if;
  v_details := coalesce(v_listing.details,'{}'::jsonb) - '_sellerPaused' - '_sellerPauseModerationClear';
  if p_status='hidden' then v_details := v_details || pg_catalog.jsonb_build_object('_moderationHidden',true);
  else v_details := v_details - '_moderationHidden'; end if;
  update public.listings set status=p_status,details=v_details where id=p_listing_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_listing.user_id,case when p_status='hidden' then 'listing_hidden' else 'listing_restored' end,
    pg_catalog.format('Listing "%s" (%s) was %s by an administrator.',v_listing.title,v_listing.id,p_status));
  return pg_catalog.jsonb_build_object('listing_id',v_listing.id,'user_id',v_listing.user_id,'title',v_listing.title,'status',p_status);
end;
$function$;

create or replace function public.admin_update_support_ticket(p_ticket_id uuid,p_status text,p_update_reply boolean,p_admin_reply text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_ticket public.support_tickets%rowtype;
  v_action text;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id=v_admin_id) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;
  if p_ticket_id is null or p_status is null or p_status not in ('open','in_progress','resolved')
     or p_update_reply is null or (p_update_reply and (p_admin_reply is null or pg_catalog.length(p_admin_reply)>5000)) then
    raise exception 'A valid ticket update is required' using errcode='22023';
  end if;
  select * into v_ticket from public.support_tickets where id=p_ticket_id for update;
  if not found then raise exception 'Support ticket was not found' using errcode='P0002'; end if;
  v_action := case when p_update_reply then 'support_ticket_replied' when p_status='resolved' then 'support_ticket_resolved' else 'support_ticket_reopened' end;
  update public.support_tickets set status=p_status,admin_reply=case when p_update_reply then p_admin_reply else admin_reply end,updated_at=pg_catalog.now() where id=p_ticket_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_ticket.user_id,v_action,'Support ticket ' || p_ticket_id::text || ': ' || pg_catalog.replace(v_action,'_',' ') || '.');
  return pg_catalog.jsonb_build_object('ticket_id',p_ticket_id,'user_id',v_ticket.user_id,'status',p_status,'action',v_action);
end;
$function$;

create or replace function public.admin_record_user_warning(p_report_id uuid,p_notes text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id=v_admin_id) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;
  if p_report_id is null or pg_catalog.length(coalesce(v_notes,''))>1000 then
    raise exception 'A valid report and note are required' using errcode='22023';
  end if;
  select * into v_report from public.user_reports where id=p_report_id for update;
  if not found then raise exception 'User report was not found' using errcode='P0002'; end if;
  insert into public.admin_audit_logs(admin_id,report_id,target_user_id,action,notes)
  values (v_admin_id,v_report.id,v_report.reported_user_id,'warning_recorded',coalesce(v_notes,'Warning recorded for review'));
  return pg_catalog.jsonb_build_object('report_id',v_report.id,'target_user_id',v_report.reported_user_id,'action','warning_recorded');
end;
$function$;

create or replace function public.admin_record_service_payment_review_note(p_order_id uuid,p_notes text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_order_user_id uuid;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id=v_admin_id) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;
  if p_order_id is null or v_notes is null or pg_catalog.length(v_notes)>1000 then
    raise exception 'A valid payment order and note are required' using errcode='22023';
  end if;
  execute 'select user_id from public.service_payment_orders where id = $1 for update'
    into v_order_user_id using p_order_id;
  if not found then raise exception 'Payment order was not found' using errcode='P0002'; end if;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_order_user_id,'service_payment_review_note',pg_catalog.format('Service payment order %s: %s',p_order_id,v_notes));
  return pg_catalog.jsonb_build_object('order_id',p_order_id,'action','service_payment_review_note');
end;
$function$;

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

revoke all on function public.admin_update_user_report(uuid,text) from public,anon,service_role;
revoke all on function public.admin_update_listing_report(uuid,text) from public,anon,service_role;
revoke all on function public.admin_review_listing_risk_flag(uuid,text,text) from public,anon,service_role;
revoke all on function public.admin_review_seller_verification(uuid,text,text) from public,anon,service_role;
revoke all on function public.admin_clear_seller_verification_document(uuid,text) from public,anon,service_role;
revoke all on function public.admin_moderate_listing(uuid,text) from public,anon,service_role;
revoke all on function public.admin_update_support_ticket(uuid,text,boolean,text) from public,anon,service_role;
revoke all on function public.admin_record_user_warning(uuid,text) from public,anon,service_role;
revoke all on function public.admin_record_service_payment_review_note(uuid,text) from public,anon,service_role;
grant execute on function public.admin_update_user_report(uuid,text) to authenticated;
grant execute on function public.admin_update_listing_report(uuid,text) to authenticated;
grant execute on function public.admin_review_listing_risk_flag(uuid,text,text) to authenticated;
grant execute on function public.admin_review_seller_verification(uuid,text,text) to authenticated;
grant execute on function public.admin_clear_seller_verification_document(uuid,text) to authenticated;
grant execute on function public.admin_moderate_listing(uuid,text) to authenticated;
grant execute on function public.admin_update_support_ticket(uuid,text,boolean,text) to authenticated;
grant execute on function public.admin_record_user_warning(uuid,text) to authenticated;
grant execute on function public.admin_record_service_payment_review_note(uuid,text) to authenticated;

-- Consolidated from supabase/migrations/20261214203000_admin_moderation_write_privileges.sql
-- Restrict browser-side moderation writes to the atomic admin RPCs.
-- Preserve user report submission and seller verification request submission.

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
security definer
set search_path = ''
as $function$
declare
  v_report_reference_removed boolean := false;
  v_target_reference_removed boolean := false;
begin
  -- PostgreSQL referential actions for the two ON DELETE SET NULL FKs are
  -- nested trigger updates. Permit only the exact FK nullifications whose
  -- referenced parent row has already been deleted. Every changed reference
  -- is checked independently; one missing parent cannot authorize another.
  if pg_catalog.pg_trigger_depth() > 1
     and new.id is not distinct from old.id
     and new.admin_id is not distinct from old.admin_id
     and new.action is not distinct from old.action
     and new.notes is not distinct from old.notes
     and new.created_at is not distinct from old.created_at
     and (
       new.report_id is not distinct from old.report_id
       or (old.report_id is not null and new.report_id is null)
     )
     and (
       new.target_user_id is not distinct from old.target_user_id
       or (old.target_user_id is not null and new.target_user_id is null)
     ) then
    if old.report_id is not null and new.report_id is null then
      select not exists (
        select 1 from public.user_reports where id = old.report_id
      ) into v_report_reference_removed;
    end if;

    if old.target_user_id is not null and new.target_user_id is null then
      select not exists (
        select 1 from auth.users where id = old.target_user_id
      ) into v_target_reference_removed;
    end if;

    if (old.report_id is null or new.report_id is not null or v_report_reference_removed)
       and (old.target_user_id is null or new.target_user_id is not null or v_target_reference_removed)
       and (v_report_reference_removed or v_target_reference_removed) then
      return new;
    end if;
  end if;

  raise exception 'Admin audit logs are append-only'
    using errcode = '42501';
end;
$function$;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function private.reject_admin_audit_mutation();

-- Consolidated from supabase/migrations/20261214210000_admin_moderation_privilege_followup.sql
-- Close residual table-level privileges on internal moderation/support tables.
-- Keep only the columns required by the public support-ticket submission form.

revoke truncate, trigger, references
  on table public.listing_risk_flags
  from public, anon, authenticated;

revoke truncate, trigger, references
  on table public.support_tickets
  from public, anon, authenticated;

-- Remove broad table-level INSERT and any pre-existing column-level INSERT
-- grants, then grant only the five fields submitted by SupportCenter.jsx.
revoke insert on table public.support_tickets from public, anon, authenticated;

do $block$
declare
  v_column record;
begin
  for v_column in
    select column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'support_tickets'
      and privilege_type = 'INSERT'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_column.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke insert (%I) on table public.support_tickets from PUBLIC',
        v_column.column_name
      );
    else
      execute pg_catalog.format(
        'revoke insert (%I) on table public.support_tickets from %I',
        v_column.column_name, v_column.grantee
      );
    end if;
  end loop;
end;
$block$;

grant insert (user_id, email, subject, category, message)
  on table public.support_tickets to authenticated;

-- Consolidated from supabase/migrations/20261214213000_admin_moderation_transition_guards.sql
-- Tighten admin moderation state transitions and audit evidence access before reads.

create or replace function public.admin_update_user_report(p_report_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null or p_status is null or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;
  select * into v_report from public.user_reports where id = p_report_id for update;
  if not found then raise exception 'User report was not found' using errcode = 'P0002'; end if;
  if v_report.status not in ('open','reviewing') then
    raise exception 'Only open or reviewing reports can be updated' using errcode = '23514';
  end if;
  update public.user_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,report_id,target_user_id,action,notes)
  values (v_admin_id,p_report_id,v_report.reported_user_id,
    case when p_status='resolved' then 'report_resolved' when p_status='dismissed' then 'report_dismissed' else 'report_marked_reviewing' end,
    pg_catalog.format('User report %s marked %s.',p_report_id,p_status));
  return pg_catalog.jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

create or replace function public.admin_update_listing_report(p_report_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.listing_reports%rowtype;
  v_seller_id uuid;
  v_title text;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null or p_status is null or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid listing report status' using errcode = '22023';
  end if;
  select * into v_report from public.listing_reports where id = p_report_id for update;
  if not found then raise exception 'Listing report was not found' using errcode = 'P0002'; end if;
  if v_report.status not in ('open','reviewing') then
    raise exception 'Only open or reviewing listing reports can be updated' using errcode = '23514';
  end if;
  select l.user_id,l.title into v_seller_id,v_title from public.listings l where l.id = v_report.listing_id;
  update public.listing_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_seller_id,
    case when p_status='resolved' then 'listing_report_resolved' when p_status='dismissed' then 'listing_report_dismissed' else 'listing_report_marked_reviewing' end,
    pg_catalog.format('Listing report %s for "%s" marked %s. Reason: %s. %s',p_report_id,coalesce(v_title,'deleted listing'),p_status,v_report.reason,coalesce(v_report.details,'')));
  return pg_catalog.jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

create or replace function public.admin_review_listing_risk_flag(p_flag_id uuid,p_status text,p_review_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_flag public.listing_risk_flags%rowtype;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_review_note,'')),'');
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_flag_id is null or p_status is null or p_status not in ('reviewed','dismissed') or pg_catalog.length(coalesce(p_review_note,'')) > 1000 then
    raise exception 'Invalid risk flag decision or note' using errcode = '22023';
  end if;
  select * into v_flag from public.listing_risk_flags where id = p_flag_id for update;
  if not found then raise exception 'Risk flag was not found' using errcode = 'P0002'; end if;
  if v_flag.status <> 'open' then
    raise exception 'Only open risk flags can be reviewed' using errcode = '23514';
  end if;
  update public.listing_risk_flags set status=p_status,reviewed_at=pg_catalog.now(),reviewed_by=v_admin_id,review_note=v_note where id=p_flag_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (v_admin_id,v_flag.seller_id,case when p_status='dismissed' then 'listing_risk_dismissed' else 'listing_risk_reviewed' end,
    pg_catalog.format('Risk flag %s (%s) for listing %s: %s',p_flag_id,v_flag.signal,v_flag.listing_id,coalesce(v_note,p_status)));
  return pg_catalog.jsonb_build_object('flag_id',p_flag_id,'status',p_status);
end;
$function$;

-- Consolidated from supabase/migrations/20261219013000_admin_users_read_only_browser_grants.sql
-- Browser clients may inspect only their own admin grant; they must never manage membership.
-- Preserve service_role access for controlled server-side administration.

alter table public.admin_users enable row level security;

revoke all privileges on table public.admin_users
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level grants. Remove those too.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'admin_users'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke all (%I) on table public.admin_users from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke all (%I) on table public.admin_users from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Authenticated users may read only their own row under the existing RLS policy.
grant select on table public.admin_users to authenticated;

-- Consolidated from supabase/migrations/20261225233828_sync_admin_audit_action_constraint.sql
-- Keep the append-only admin audit action constraint in sync with every
-- action emitted by the atomic moderation RPCs.
--
-- Without these values, SECURITY DEFINER RPCs update their target row and then
-- fail when the audit INSERT violates admin_audit_logs_action_check. The
-- transaction rolls back, so the moderation decision is not committed.

alter table public.admin_audit_logs
  drop constraint if exists admin_audit_logs_action_check;

alter table public.admin_audit_logs
  add constraint admin_audit_logs_action_check
  check (action = any (array[
    'report_resolved',
    'report_dismissed',
    'report_marked_reviewing',
    'report_evidence_viewed',
    'warning_recorded',
    'block_reviewed',
    'listing_report_resolved',
    'listing_report_dismissed',
    'listing_report_marked_reviewing',
    'support_ticket_replied',
    'support_ticket_resolved',
    'support_ticket_reopened',
    'listing_hidden',
    'listing_restored',
    'account_suspended',
    'account_banned',
    'account_restored',
    'moderation_lock_reconciled',
    'listing_risk_reviewed',
    'listing_risk_dismissed',
    'seller_identity_verified',
    'seller_identity_verification_rejected',
    'seller_verification_document_deleted',
    'service_payment_review_note'
  ]::text[]));

-- Consolidated from supabase/migrations/20261227040000_secure_listing_report_moderation_writes.sql
-- Keep listing report moderation behind the audited admin RPC.
-- Reporters may insert only their report payload; clients cannot edit moderation
-- status, identity, timestamps, or delete reports directly.

revoke insert, update, delete
  on table public.listing_reports
  from public, anon, authenticated;

-- Remove legacy column-level grants as well as table-level grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listing_reports'
      and privilege_type in ('INSERT', 'UPDATE')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listing_reports from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listing_reports from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

grant insert (listing_id, reporter_id, reason, details)
  on table public.listing_reports to authenticated;

create or replace function public.admin_update_listing_report(
  p_report_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.listing_reports%rowtype;
  v_seller_id uuid;
  v_title text;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_report_id is null or p_status is null
     or p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'Invalid listing report status' using errcode = '22023';
  end if;

  select * into v_report
  from public.listing_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'Listing report was not found' using errcode = 'P0002';
  end if;

  if v_report.status not in ('open', 'reviewing') then
    raise exception 'Only open or reviewing listing reports can be updated'
      using errcode = '23514';
  end if;

  select l.user_id, l.title
    into v_seller_id, v_title
  from public.listings l
  where l.id = v_report.listing_id;

  update public.listing_reports
     set status = p_status
   where id = p_report_id;

  insert into public.admin_audit_logs(admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_seller_id,
    case
      when p_status = 'resolved' then 'listing_report_resolved'
      when p_status = 'dismissed' then 'listing_report_dismissed'
      else 'listing_report_marked_reviewing'
    end,
    pg_catalog.format(
      'Listing report %s for "%s" marked %s. Reason: %s. %s',
      p_report_id,
      coalesce(v_title, 'deleted listing'),
      p_status,
      v_report.reason,
      coalesce(v_report.details, '')
    )
  );

  return pg_catalog.jsonb_build_object('report_id', p_report_id, 'status', p_status);
end;
$function$;

alter function public.admin_update_listing_report(uuid, text) owner to postgres;
revoke all on function public.admin_update_listing_report(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_update_listing_report(uuid, text)
  to authenticated;

-- Consolidated from supabase/migrations/20261227050000_make_admin_audit_logs_append_only.sql
-- Make administrative audit records append-only and remove browser write access.
-- SECURITY DEFINER admin RPCs owned by postgres continue to append audit events.

create or replace function private.reject_admin_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_report_reference_removed boolean := false;
  v_target_reference_removed boolean := false;
begin
  -- PostgreSQL referential actions for the two ON DELETE SET NULL FKs are
  -- nested trigger updates. Permit only exact FK nullifications after each
  -- referenced parent is absent; all other audit mutations remain rejected.
  if pg_catalog.pg_trigger_depth() > 1
     and new.id is not distinct from old.id
     and new.admin_id is not distinct from old.admin_id
     and new.action is not distinct from old.action
     and new.notes is not distinct from old.notes
     and new.created_at is not distinct from old.created_at
     and (
       new.report_id is not distinct from old.report_id
       or (old.report_id is not null and new.report_id is null)
     )
     and (
       new.target_user_id is not distinct from old.target_user_id
       or (old.target_user_id is not null and new.target_user_id is null)
     ) then
    if old.report_id is not null and new.report_id is null then
      select not exists (
        select 1 from public.user_reports where id = old.report_id
      ) into v_report_reference_removed;
    end if;

    if old.target_user_id is not null and new.target_user_id is null then
      select not exists (
        select 1 from auth.users where id = old.target_user_id
      ) into v_target_reference_removed;
    end if;

    if (old.report_id is null or new.report_id is not null or v_report_reference_removed)
       and (old.target_user_id is null or new.target_user_id is not null or v_target_reference_removed)
       and (v_report_reference_removed or v_target_reference_removed) then
      return new;
    end if;
  end if;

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

-- Audit history is browser-read-only. Remove every table-level privilege beyond SELECT,
-- including MAINTAIN retained by the production baseline; audited SECURITY DEFINER
-- RPCs owned by postgres remain the only browser-triggered append path.
revoke insert, update, delete, truncate, references, trigger, maintain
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

-- Consolidated from supabase/migrations/20261227060000_secure_listing_moderation_and_column_grants.sql
-- Bring production listing write boundaries in line with the reviewed staging controls.
-- Sellers retain supported listing CRUD, but cannot forge identity/system fields or
-- reactivate/remove the marker from an administrator-hidden listing.

create or replace function public.guard_moderation_hidden_listing_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_is_admin boolean := false;
  v_was_moderation_hidden boolean := false;
  v_is_moderation_hidden boolean := false;
begin
  -- Trusted server-side maintenance without an end-user JWT is allowed.
  if v_actor is null then
    return new;
  end if;

  select exists (
    select 1 from public.admin_users a where a.user_id = v_actor
  ) into v_is_admin;

  if v_is_admin then
    return new;
  end if;

  v_is_moderation_hidden :=
    coalesce(new.details ->> '_moderationHidden', 'false') = 'true';

  if tg_op = 'INSERT' then
    if v_is_moderation_hidden then
      raise exception 'Only administrators can mark a listing as moderation-hidden'
        using errcode = '42501';
    end if;
    return new;
  end if;

  v_was_moderation_hidden :=
    coalesce(old.details ->> '_moderationHidden', 'false') = 'true';

  if v_was_moderation_hidden
     and (new.status = 'active' or not v_is_moderation_hidden) then
    raise exception 'This listing was hidden by moderation and can only be restored by an administrator'
      using errcode = '42501';
  end if;

  if v_is_moderation_hidden and not v_was_moderation_hidden then
    raise exception 'Only administrators can mark a listing as moderation-hidden'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

alter function public.guard_moderation_hidden_listing_state() owner to postgres;
revoke all on function public.guard_moderation_hidden_listing_state()
  from public, anon, authenticated;

drop trigger if exists listings_guard_moderation_hidden_state on public.listings;
create trigger listings_guard_moderation_hidden_state
before insert or update of status, details on public.listings
for each row execute function public.guard_moderation_hidden_listing_state();

-- Sellers may request a renewal, but cannot choose an arbitrary expiry.
-- Match the reviewed staging trigger: every authenticated expiry write is
-- replaced with a database-calculated 30-day expiry.
create or replace function public.guard_listing_expiry_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if auth.uid() is not null
     and new.expires_at is distinct from old.expires_at then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

alter function public.guard_listing_expiry_write() owner to postgres;
revoke all on function public.guard_listing_expiry_write()
  from public, anon;

drop trigger if exists listings_guard_expiry_write on public.listings;
create trigger listings_guard_expiry_write
before update of expires_at on public.listings
for each row execute function public.guard_listing_expiry_write();

-- Remove table-wide and legacy column-level client INSERT/UPDATE grants.
revoke insert, update on table public.listings
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listings'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Seller create/edit fields used by the current listing form and My Ads workflow.
grant insert (
  user_id, title, price, currency, city, category, condition, description, photo_urls, details
) on table public.listings to authenticated;

grant update (
  title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency
) on table public.listings to authenticated;

-- Anonymous users remain read-only; sellers keep the existing owner-scoped DELETE.
revoke insert, update, delete, truncate, references, trigger, maintain
  on table public.listings from public, anon;
revoke truncate, references, trigger, maintain
  on table public.listings from authenticated;

-- Consolidated from supabase/migrations/20261227070000_secure_seller_verification_request_writes.sql
-- Keep seller verification requests append-only for browser users after submission.
-- Sellers may submit a pending request; review and document cleanup are performed
-- only by the audited SECURITY DEFINER RPCs.

revoke insert, update, delete on table public.seller_verification_requests
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'seller_verification_requests'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.seller_verification_requests from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.seller_verification_requests from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Preserve the exact seller submission fields used by SellerProfile.jsx.
-- Status, request ID, timestamps and review fields come from database defaults/RPC.
grant insert (user_id, document_path, document_type)
  on table public.seller_verification_requests to authenticated;

create or replace function public.admin_clear_seller_verification_document(
  p_request_id uuid,
  p_expected_document_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_request_id is null
     or nullif(pg_catalog.btrim(p_expected_document_path), '') is null then
    raise exception 'A request ID and document path are required' using errcode = '22023';
  end if;

  select * into v_request
    from public.seller_verification_requests
   where id = p_request_id
   for update;

  if not found then
    raise exception 'Seller verification request was not found' using errcode = 'P0002';
  end if;

  if v_request.status not in ('approved', 'rejected')
     or v_request.document_path is distinct from p_expected_document_path then
    raise exception 'The reviewed document reference has changed'
      using errcode = '40001';
  end if;

  update public.seller_verification_requests
     set document_path = null
   where id = p_request_id;

  insert into public.admin_audit_logs (
    admin_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    v_request.user_id,
    'seller_verification_document_deleted',
    pg_catalog.format(
      'Removed reviewed verification document for request %s.',
      p_request_id
    )
  );

  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id,
    'document_path_cleared', true
  );
end;
$function$;

alter function public.admin_clear_seller_verification_document(uuid, text)
  owner to postgres;
revoke all on function public.admin_clear_seller_verification_document(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_clear_seller_verification_document(uuid, text)
  to authenticated;

-- Consolidated from supabase/migrations/20261227120000_require_audited_admin_chat_evidence_access.sql
-- Restore audited, time-limited administrator access to private chat evidence.
-- Participants retain their existing RLS access; admins must explicitly open
-- a report's evidence through the audit RPC before SELECT access is granted.


-- Also remove the audited name so this migration can safely reconcile a staging
-- database where the audited policy was already installed by an earlier rollout.
drop policy if exists "Admins can investigate audited reported conversations"
  on public.conversations;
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

-- Also remove the audited name so this migration can safely reconcile a staging
-- database where the audited policy was already installed by an earlier rollout.
drop policy if exists "Admins can review audited reported chat evidence"
  on public.messages;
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

-- Consolidated from supabase/migrations/20261227142000_restore_audited_admin_listing_moderation.sql
-- Require all administrator listing decisions to use the audited RPC.

drop policy if exists "Admins can moderate listings" on public.listings;

-- Remove the remaining legacy direct administrator UPDATE policies.
-- The corresponding audited SECURITY DEFINER RPCs above are the sole admin
-- write path. Keep seller-owned listing updates and reporter INSERT policies.
drop policy if exists "Admins can update user reports"
  on public.user_reports;
drop policy if exists "Admins can update listing reports"
  on public.listing_reports;
drop policy if exists "Admins can review seller verification requests"
  on public.seller_verification_requests;
drop policy if exists "Admins respond to support tickets"
  on public.support_tickets;

create or replace function public.admin_moderate_listing(p_listing_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_details jsonb;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_listing_id is null or p_status is null or p_status not in ('hidden', 'active') then
    raise exception 'A listing ID and supported moderation status are required'
      using errcode = '22023';
  end if;

  select * into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception 'Listing was not found' using errcode = 'P0002';
  end if;

  if p_status = 'hidden' and v_listing.status <> 'active' then
    raise exception 'Only active listings can be hidden by moderation'
      using errcode = '23514';
  end if;

  if p_status = 'active' then
    if v_listing.status <> 'hidden' then
      raise exception 'Only hidden listings can be restored' using errcode = '23514';
    end if;
    if v_listing.expires_at is not null and v_listing.expires_at <= pg_catalog.now() then
      raise exception 'Expired listings cannot be restored' using errcode = '23514';
    end if;
  end if;

  v_details := coalesce(v_listing.details, '{}'::jsonb)
    - '_sellerPaused' - '_sellerPauseModerationClear';
  if p_status = 'hidden' then
    v_details := v_details || pg_catalog.jsonb_build_object('_moderationHidden', true);
  else
    v_details := v_details - '_moderationHidden';
  end if;

  update public.listings
  set status = p_status, details = v_details
  where id = p_listing_id;

  insert into public.admin_audit_logs(admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_listing.user_id,
    case when p_status = 'hidden' then 'listing_hidden' else 'listing_restored' end,
    pg_catalog.format(
      'Listing "%s" (%s) was %s by an administrator.',
      v_listing.title, v_listing.id, p_status
    )
  );

  return pg_catalog.jsonb_build_object(
    'listing_id', v_listing.id,
    'user_id', v_listing.user_id,
    'title', v_listing.title,
    'status', p_status
  );
end;
$function$;

alter function public.admin_moderate_listing(uuid, text) owner to postgres;
revoke all on function public.admin_moderate_listing(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_moderate_listing(uuid, text) to authenticated;


-- Consolidated from supabase/migrations/20261227141000_restore_suspended_listing_activation_guard.sql
-- Prevent suspended or permanently banned accounts from publishing active listings.

create or replace function private.prevent_suspended_listing_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'active' then
    -- Listing UPDATE already owns its row lock when this BEFORE ROW trigger
    -- runs. Never wait here for the moderation advisory lock: moderation takes
    -- that lock before it locks listings, so blocking in this trigger can form
    -- a row-lock/advisory-lock deadlock. Fail fast and let the seller retry.
    if not pg_catalog.pg_try_advisory_xact_lock(
      pg_catalog.hashtextextended(new.user_id::text, 0)
    ) then
      raise exception 'Listing activation is being serialized with an account moderation operation. Please retry.'
        using errcode = '40001';
    end if;
    if exists (
      select 1 from public.user_moderation m
      where m.user_id = new.user_id
        and (
          m.status = 'permanently_banned'
          or (m.status = 'suspended' and m.suspended_until > pg_catalog.now())
        )
    ) then
      raise exception 'This account is restricted from publishing active listings'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
alter function private.prevent_suspended_listing_activation() owner to postgres;
revoke all on function private.prevent_suspended_listing_activation()
  from public, anon, authenticated;
drop trigger if exists listings_block_suspended_activation on public.listings;
create trigger listings_block_suspended_activation
before insert or update of status, user_id on public.listings
for each row execute function private.prevent_suspended_listing_activation();

-- Consolidated from supabase/migrations/20261227143000_restore_listing_reactivation_expiry_policy.sql
-- Align production listing reactivation expiry with the reviewed staging behavior.
-- Every transition into active receives a fresh 30-day period. The seller-facing
-- expiry-write guard remains in place and arbitrary timestamps are never accepted.

create or replace function public.refresh_listing_expiry_on_reactivation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

alter function public.refresh_listing_expiry_on_reactivation() owner to postgres;
revoke all on function public.refresh_listing_expiry_on_reactivation()
  from public, anon, authenticated;

drop trigger if exists listings_refresh_expiry on public.listings;
create trigger listings_refresh_expiry
before insert or update of status on public.listings
for each row execute function public.refresh_listing_expiry_on_reactivation();


-- Preserve the reviewed row-count check for dynamic service-payment lookup.
create or replace function public.admin_record_service_payment_review_note(
  p_order_id uuid,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_order_user_id uuid;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
  v_rows bigint;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id=v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;

  if p_order_id is null or v_notes is null or pg_catalog.length(v_notes)>1000 then
    raise exception 'A valid payment order and note are required' using errcode='22023';
  end if;

  execute 'select user_id from public.service_payment_orders where id = $1 for update'
    into v_order_user_id using p_order_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Payment order was not found' using errcode='P0002';
  end if;

  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (
    v_admin_id,
    v_order_user_id,
    'service_payment_review_note',
    pg_catalog.format('Service payment order %s: %s',p_order_id,v_notes)
  );

  return pg_catalog.jsonb_build_object(
    'order_id',p_order_id,
    'action','service_payment_review_note'
  );
end;
$function$;

revoke all on function public.admin_record_service_payment_review_note(uuid,text)
  from public,anon,service_role;
grant execute on function public.admin_record_service_payment_review_note(uuid,text)
  to authenticated;
