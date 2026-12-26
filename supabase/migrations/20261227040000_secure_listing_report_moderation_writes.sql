-- Keep listing report moderation behind the audited admin RPC.
-- Reporters may insert only their report payload; clients cannot edit moderation
-- status, identity, timestamps, or delete reports directly.
begin;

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

commit;
