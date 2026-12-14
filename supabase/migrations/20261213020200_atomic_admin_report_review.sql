-- Make report and risk-flag decisions atomic with their audit entries.
-- Each RPC derives the actor from auth.uid() and verifies admin membership.

begin;

create or replace function public.admin_update_user_report(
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
  v_report public.user_reports%rowtype;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_report_id is null or p_status is null
     or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;

  select * into v_report from public.user_reports
  where id = p_report_id for update;
  if not found then
    raise exception 'Report was not found' using errcode = 'P0002';
  end if;

  update public.user_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,report_id,target_user_id,action,notes)
  values (
    v_admin_id,p_report_id,v_report.reported_user_id,
    case when p_status='resolved' then 'report_resolved'
         when p_status='dismissed' then 'report_dismissed'
         else 'report_marked_reviewing' end,
    pg_catalog.format('User report %s marked %s.',p_report_id,p_status)
  );
  return jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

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
     or p_status not in ('reviewing','resolved','dismissed') then
    raise exception 'Invalid listing report status' using errcode = '22023';
  end if;

  select * into v_report from public.listing_reports
  where id = p_report_id for update;
  if not found then
    raise exception 'Listing report was not found' using errcode = 'P0002';
  end if;

  select l.user_id,l.title into v_seller_id,v_title
  from public.listings l where l.id = v_report.listing_id;

  update public.listing_reports set status = p_status where id = p_report_id;
  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (
    v_admin_id,v_seller_id,
    case when p_status='resolved' then 'listing_report_resolved'
         when p_status='dismissed' then 'listing_report_dismissed'
         else 'listing_report_marked_reviewing' end,
    pg_catalog.format(
      'Listing report %s for "%s" marked %s. Reason: %s. %s',
      p_report_id,coalesce(v_title,'deleted listing'),p_status,
      v_report.reason,coalesce(v_report.details,'')
    )
  );
  return jsonb_build_object('report_id',p_report_id,'status',p_status);
end;
$function$;

create or replace function public.admin_review_listing_risk_flag(
  p_flag_id uuid,
  p_status text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_flag public.listing_risk_flags%rowtype;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_review_note,'')),'');
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;
  if p_flag_id is null or p_status is null
     or p_status not in ('reviewed','dismissed') then
    raise exception 'Invalid risk flag status' using errcode = '22023';
  end if;
  if pg_catalog.length(coalesce(p_review_note,'')) > 1000 then
    raise exception 'Review note is too long' using errcode = '22023';
  end if;

  select * into v_flag from public.listing_risk_flags
  where id = p_flag_id for update;
  if not found then
    raise exception 'Risk flag was not found' using errcode = 'P0002';
  end if;

  update public.listing_risk_flags
  set status = p_status, reviewed_at = pg_catalog.now(),
      reviewed_by = v_admin_id, review_note = v_note
  where id = p_flag_id;

  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (
    v_admin_id,v_flag.seller_id,
    case when p_status='dismissed' then 'listing_risk_dismissed' else 'listing_risk_reviewed' end,
    pg_catalog.format(
      'Risk flag %s (%s) for listing %s: %s',
      p_flag_id,v_flag.signal,v_flag.listing_id,coalesce(v_note,p_status)
    )
  );
  return jsonb_build_object('flag_id',p_flag_id,'status',p_status);
end;
$function$;

revoke all on function public.admin_update_user_report(uuid,text)
  from public,anon,service_role;
revoke all on function public.admin_update_listing_report(uuid,text)
  from public,anon,service_role;
revoke all on function public.admin_review_listing_risk_flag(uuid,text,text)
  from public,anon,service_role;
grant execute on function public.admin_update_user_report(uuid,text) to authenticated;
grant execute on function public.admin_update_listing_report(uuid,text) to authenticated;
grant execute on function public.admin_review_listing_risk_flag(uuid,text,text) to authenticated;

commit;
