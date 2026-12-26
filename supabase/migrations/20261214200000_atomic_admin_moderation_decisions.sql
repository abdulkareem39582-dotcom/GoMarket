-- Atomic admin moderation decisions and audit events.
-- These RPCs derive the actor from auth.uid(); clients cannot choose an admin ID.

begin;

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

create or replace function public.admin_record_report_evidence_view(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
begin
  if v_admin_id is null or not exists (select 1 from public.admin_users a where a.user_id = v_admin_id) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null then raise exception 'A report ID is required' using errcode = '22023'; end if;
  select * into v_report from public.user_reports where id=p_report_id for update;
  if not found then raise exception 'User report was not found' using errcode = 'P0002'; end if;
  insert into public.admin_audit_logs(admin_id,report_id,target_user_id,action,notes)
  values (v_admin_id,v_report.id,v_report.reported_user_id,'report_evidence_viewed',pg_catalog.format('Admin opened chat evidence for report %s.',v_report.id));
  return pg_catalog.jsonb_build_object('report_id',v_report.id,'action','report_evidence_viewed');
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

revoke all on function public.admin_update_user_report(uuid,text) from public,anon,service_role;
revoke all on function public.admin_update_listing_report(uuid,text) from public,anon,service_role;
revoke all on function public.admin_review_listing_risk_flag(uuid,text,text) from public,anon,service_role;
revoke all on function public.admin_review_seller_verification(uuid,text,text) from public,anon,service_role;
revoke all on function public.admin_clear_seller_verification_document(uuid,text) from public,anon,service_role;
revoke all on function public.admin_record_report_evidence_view(uuid) from public,anon,service_role;
revoke all on function public.admin_moderate_listing(uuid,text) from public,anon,service_role;
revoke all on function public.admin_update_support_ticket(uuid,text,boolean,text) from public,anon,service_role;
revoke all on function public.admin_record_user_warning(uuid,text) from public,anon,service_role;
revoke all on function public.admin_record_service_payment_review_note(uuid,text) from public,anon,service_role;
grant execute on function public.admin_update_user_report(uuid,text) to authenticated;
grant execute on function public.admin_update_listing_report(uuid,text) to authenticated;
grant execute on function public.admin_review_listing_risk_flag(uuid,text,text) to authenticated;
grant execute on function public.admin_review_seller_verification(uuid,text,text) to authenticated;
grant execute on function public.admin_clear_seller_verification_document(uuid,text) to authenticated;
grant execute on function public.admin_record_report_evidence_view(uuid) to authenticated;
grant execute on function public.admin_moderate_listing(uuid,text) to authenticated;
grant execute on function public.admin_update_support_ticket(uuid,text,boolean,text) to authenticated;
grant execute on function public.admin_record_user_warning(uuid,text) to authenticated;
grant execute on function public.admin_record_service_payment_review_note(uuid,text) to authenticated;

commit;
