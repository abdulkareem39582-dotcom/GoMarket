-- Restrict browser writes on both report tables to reporter-submitted fields
-- and route moderation changes through authenticated, audited admin RPCs.
-- This is safe to apply to staging where the RPC already exists and to
-- production where the current AdminDashboard expects this RPC but it is absent.
begin;

revoke insert, update, delete
  on table public.listing_reports
  from public, anon, authenticated;

-- Table-level REVOKE does not remove separately granted column privileges.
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

-- Report identity, status, ID and timestamps remain database-controlled.
grant insert (listing_id, reporter_id, reason, details)
  on table public.listing_reports to authenticated;

-- The application uses admin_update_listing_report; remove the redundant
-- direct UPDATE policy so moderation has one audited write path.
drop policy if exists "Admins can update listing reports"
  on public.listing_reports;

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
  if v_admin_id is null
     or not exists (
       select 1 from public.admin_users a where a.user_id = v_admin_id
     ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_report_id is null
     or p_status is null
     or p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'Invalid listing report status'
      using errcode = '22023';
  end if;

  select * into v_report
  from public.listing_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'Listing report was not found'
      using errcode = 'P0002';
  end if;

  if v_report.status not in ('open', 'reviewing') then
    raise exception 'Only open or reviewing listing reports can be updated'
      using errcode = '23514';
  end if;

  select l.user_id, l.title into v_seller_id, v_title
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

  return pg_catalog.jsonb_build_object(
    'report_id', p_report_id,
    'status', p_status
  );
end;
$function$;

alter function public.admin_update_listing_report(uuid, text)
  owner to postgres;
revoke all on function public.admin_update_listing_report(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_update_listing_report(uuid, text)
  to authenticated;

-- Fail closed if legacy browser writes remain or reporter submission is lost.
do $verify$
declare
  v_grant record;
begin
  if has_table_privilege('authenticated', 'public.listing_reports', 'INSERT')
     or has_table_privilege('authenticated', 'public.listing_reports', 'UPDATE')
     or has_table_privilege('authenticated', 'public.listing_reports', 'DELETE')
     or has_table_privilege('anon', 'public.listing_reports', 'INSERT')
     or has_table_privilege('anon', 'public.listing_reports', 'UPDATE')
     or has_table_privilege('anon', 'public.listing_reports', 'DELETE') then
    raise exception 'Unexpected table-level browser write privilege remains on listing_reports';
  end if;

  for v_grant in
    select grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listing_reports'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
      and not (
        grantee = 'authenticated'
        and privilege_type = 'INSERT'
        and column_name in ('listing_id', 'reporter_id', 'reason', 'details')
      )
  loop
    raise exception 'Unexpected listing_reports column grant: % % (%)',
      v_grant.grantee, v_grant.privilege_type, v_grant.column_name;
  end loop;

  if not has_column_privilege('authenticated', 'public.listing_reports', 'listing_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.listing_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.listing_reports', 'reason', 'INSERT')
     or not has_column_privilege('authenticated', 'public.listing_reports', 'details', 'INSERT') then
    raise exception 'Required reporter INSERT column grants are missing';
  end if;

  if has_column_privilege('authenticated', 'public.listing_reports', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.listing_reports', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.listing_reports', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.listing_reports', 'status', 'UPDATE') then
    raise exception 'Browser clients can still write listing-report system fields';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'listing_reports'
      and cmd = 'UPDATE'
  ) then
    raise exception 'A direct listing_reports UPDATE policy remains';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.admin_update_listing_report(uuid,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.admin_update_listing_report(uuid,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'service_role',
       'public.admin_update_listing_report(uuid,text)',
       'EXECUTE'
     ) then
    raise exception 'Listing-report admin RPC execute grants are incorrect';
  end if;
end;
$verify$;

commit;

-- Recovery: if the RPC requires correction, replace its function body from
-- this migration while retaining the least-privilege table grants. Do not
-- restore broad INSERT/UPDATE/DELETE grants or direct moderation policies.


-- Apply the same least-privilege pattern to user reports. Production currently
-- lacks message_id while staging has it, so grant that optional field only
-- when the column exists. The report moderation RPC uses the shared columns.
revoke insert, update, delete
  on table public.user_reports
  from public, anon, authenticated;

-- Remove legacy column-level grants left behind by table-level REVOKE.
do $user_report_grants$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_reports'
      and privilege_type in ('INSERT', 'UPDATE')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_reports from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_reports from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$user_report_grants$;

grant insert (reporter_id, reported_user_id, conversation_id, reason)
  on table public.user_reports to authenticated;

do $optional_message_id$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_reports'
      and column_name = 'message_id'
  ) then
    execute 'grant insert (message_id) on table public.user_reports to authenticated';
  end if;
end;
$optional_message_id$;

drop policy if exists "Admins can update user reports"
  on public.user_reports;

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
  if v_admin_id is null
     or not exists (
       select 1 from public.admin_users a where a.user_id = v_admin_id
     ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_report_id is null
     or p_status is null
     or p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'Invalid report status'
      using errcode = '22023';
  end if;

  select * into v_report
  from public.user_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'User report was not found'
      using errcode = 'P0002';
  end if;

  if v_report.status not in ('open', 'reviewing') then
    raise exception 'Only open or reviewing reports can be updated'
      using errcode = '23514';
  end if;

  update public.user_reports
     set status = p_status
   where id = p_report_id;

  insert into public.admin_audit_logs(
    admin_id, report_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    p_report_id,
    v_report.reported_user_id,
    case
      when p_status = 'resolved' then 'report_resolved'
      when p_status = 'dismissed' then 'report_dismissed'
      else 'report_marked_reviewing'
    end,
    pg_catalog.format('User report %s marked %s.', p_report_id, p_status)
  );

  return pg_catalog.jsonb_build_object(
    'report_id', p_report_id,
    'status', p_status
  );
end;
$function$;

alter function public.admin_update_user_report(uuid, text)
  owner to postgres;
revoke all on function public.admin_update_user_report(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_update_user_report(uuid, text)
  to authenticated;

do $verify_user_reports$
declare
  v_grant record;
  v_has_message_id boolean;
begin
  if has_table_privilege('authenticated', 'public.user_reports', 'INSERT')
     or has_table_privilege('authenticated', 'public.user_reports', 'UPDATE')
     or has_table_privilege('authenticated', 'public.user_reports', 'DELETE')
     or has_table_privilege('anon', 'public.user_reports', 'INSERT')
     or has_table_privilege('anon', 'public.user_reports', 'UPDATE')
     or has_table_privilege('anon', 'public.user_reports', 'DELETE') then
    raise exception 'Unexpected table-level browser write privilege remains on user_reports';
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_reports'
      and column_name = 'message_id'
  ) into v_has_message_id;

  for v_grant in
    select grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_reports'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
      and not (
        grantee = 'authenticated'
        and privilege_type = 'INSERT'
        and (
          column_name in ('reporter_id', 'reported_user_id', 'conversation_id', 'reason')
          or (v_has_message_id and column_name = 'message_id')
        )
      )
  loop
    raise exception 'Unexpected user_reports column grant: % % (%)',
      v_grant.grantee, v_grant.privilege_type, v_grant.column_name;
  end loop;

  if not has_column_privilege('authenticated', 'public.user_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reported_user_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'conversation_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reason', 'INSERT') then
    raise exception 'Required user-report INSERT column grants are missing';
  end if;

  if has_column_privilege('authenticated', 'public.user_reports', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'status', 'UPDATE') then
    raise exception 'Browser clients can still write user-report system fields';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_reports'
      and cmd = 'UPDATE'
  ) then
    raise exception 'A direct user_reports UPDATE policy remains';
  end if;

  if not has_function_privilege(
       'authenticated',
       'public.admin_update_user_report(uuid,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'public.admin_update_user_report(uuid,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'service_role',
       'public.admin_update_user_report(uuid,text)',
       'EXECUTE'
     ) then
    raise exception 'User-report admin RPC execute grants are incorrect';
  end if;
end;
$verify_user_reports$;

-- Recovery: correct either RPC body while retaining the least-privilege
-- grants. Do not restore direct browser writes or admin UPDATE policies.
