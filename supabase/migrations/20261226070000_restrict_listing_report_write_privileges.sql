-- Reconcile report-table writes, audited moderation RPCs, rate limits and
-- listing-report reason compatibility across the known staging/production schemas.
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

-- Add message-level report linkage on production while remaining idempotent
-- on staging, which already has this column, FK, indexes and strict RLS policy.
alter table public.user_reports
  add column if not exists message_id uuid;

do $user_report_message_fk$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_reports_message_id_fkey'
      and conrelid = 'public.user_reports'::regclass
  ) then
    alter table public.user_reports
      add constraint user_reports_message_id_fkey
      foreign key (message_id) references public.messages(id) on delete set null;
  end if;
end;
$user_report_message_fk$;

create index if not exists user_reports_message_id_idx
  on public.user_reports (message_id)
  where message_id is not null;

create unique index if not exists user_reports_reporter_message_unique
  on public.user_reports (reporter_id, message_id)
  where message_id is not null;

-- Reporter-only writes; IDs, status and timestamps remain server-managed.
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

grant insert (reporter_id, reported_user_id, conversation_id, reason, message_id)
  on table public.user_reports to authenticated;
grant select (message_id)
  on table public.user_reports to authenticated;

drop policy if exists "Users can submit reports about chat participants"
  on public.user_reports;

create policy "Users can submit reports about chat participants"
on public.user_reports
for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    where c.id = user_reports.conversation_id
      and (
        (c.buyer_id = user_reports.reporter_id and c.seller_id = user_reports.reported_user_id)
        or (c.seller_id = user_reports.reporter_id and c.buyer_id = user_reports.reported_user_id)
      )
  )
  and (
    user_reports.message_id is null
    or exists (
      select 1
      from public.messages m
      where m.id = user_reports.message_id
        and m.conversation_id = user_reports.conversation_id
        and m.sender_id = user_reports.reported_user_id
        and m.sender_id <> (select auth.uid())
    )
  )
);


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
begin
  if has_table_privilege('authenticated', 'public.user_reports', 'INSERT')
     or has_table_privilege('authenticated', 'public.user_reports', 'UPDATE')
     or has_table_privilege('authenticated', 'public.user_reports', 'DELETE')
     or has_table_privilege('anon', 'public.user_reports', 'INSERT')
     or has_table_privilege('anon', 'public.user_reports', 'UPDATE')
     or has_table_privilege('anon', 'public.user_reports', 'DELETE') then
    raise exception 'Unexpected table-level browser write privilege remains on user_reports';
  end if;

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
        and column_name in ('reporter_id', 'reported_user_id', 'conversation_id', 'reason', 'message_id')
      )
  loop
    raise exception 'Unexpected user_reports column grant: % % (%)',
      v_grant.grantee, v_grant.privilege_type, v_grant.column_name;
  end loop;

  if not has_column_privilege('authenticated', 'public.user_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reported_user_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'conversation_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reason', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'message_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'message_id', 'SELECT') then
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



-- The current listing-report UI offers harassment, but production's reason
-- constraint predates that option. Existing rows already satisfy the old
-- constraint; this widens the accepted values without changing stored data.
alter table public.listing_reports
  drop constraint if exists listing_reports_reason_check;
alter table public.listing_reports
  add constraint listing_reports_reason_check
  check (reason in (
    'scam',
    'counterfeit',
    'prohibited_item',
    'misleading',
    'duplicate',
    'wrong_category',
    'harassment',
    'other'
  ));

-- Production has no report rate-limit table or trigger. Keep the same shared
-- per-user limit for listing and user reports; cleanup is bounded to 24 hours.
create table if not exists private.report_rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  report_kind text not null check (report_kind in ('listing', 'user')),
  occurred_at timestamptz not null default pg_catalog.now()
);

alter table private.report_rate_limit_events enable row level security;
revoke all on table private.report_rate_limit_events
  from public, anon, authenticated, service_role;

create index if not exists report_rate_limit_events_user_time_idx
  on private.report_rate_limit_events (user_id, occurred_at desc);

create or replace function private.enforce_report_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  recent_count integer;
  report_kind text;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if new.reporter_id is distinct from actor then
    raise exception 'Report owner must match the signed-in user' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text || ':report', 0)
  );

  delete from private.report_rate_limit_events
  where user_id = actor
    and occurred_at < pg_catalog.now() - interval '24 hours';

  select count(*) into recent_count
  from private.report_rate_limit_events
  where user_id = actor
    and occurred_at > pg_catalog.now() - interval '1 hour';

  if recent_count >= 10 then
    raise exception 'You have reached the report limit for this hour. Please try again later.'
      using errcode = 'P0001';
  end if;

  report_kind := case
    when tg_table_name = 'listing_reports' then 'listing'
    else 'user'
  end;

  insert into private.report_rate_limit_events (user_id, report_kind)
  values (actor, report_kind);

  return new;
end;
$function$;

alter function private.enforce_report_rate_limit()
  owner to postgres;
revoke all on function private.enforce_report_rate_limit()
  from public, anon, authenticated, service_role;

drop trigger if exists enforce_report_rate_limit on public.listing_reports;
create trigger enforce_report_rate_limit
before insert on public.listing_reports
for each row execute function private.enforce_report_rate_limit();

drop trigger if exists enforce_report_rate_limit on public.user_reports;
create trigger enforce_report_rate_limit
before insert on public.user_reports
for each row execute function private.enforce_report_rate_limit();

do $verify_report_hardening$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.listing_reports'::regclass
      and conname = 'listing_reports_reason_check'
      and pg_catalog.pg_get_constraintdef(oid) ilike '%harassment%'
  ) then
    raise exception 'Listing-report harassment reason is not accepted';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.listing_reports'::regclass
      and tgname = 'enforce_report_rate_limit'
      and not tgisinternal
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.user_reports'::regclass
      and tgname = 'enforce_report_rate_limit'
      and not tgisinternal
  ) then
    raise exception 'Report rate-limit triggers are missing';
  end if;

  if has_table_privilege('authenticated', 'private.report_rate_limit_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.report_rate_limit_events', 'INSERT')
     or has_table_privilege('anon', 'private.report_rate_limit_events', 'SELECT')
     or has_table_privilege('anon', 'private.report_rate_limit_events', 'INSERT')
     or has_function_privilege('authenticated', 'private.enforce_report_rate_limit()', 'EXECUTE')
     or has_function_privilege('anon', 'private.enforce_report_rate_limit()', 'EXECUTE')
     or has_function_privilege('service_role', 'private.enforce_report_rate_limit()', 'EXECUTE') then
    raise exception 'Report rate-limit internals are exposed to browser/service roles';
  end if;
end;
$verify_report_hardening$;

commit;

-- Recovery: correct RPC/trigger definitions through a forward migration while
-- retaining least-privilege grants. Do not restore direct browser writes,
-- direct admin UPDATE policies, or unrestricted report submission.
