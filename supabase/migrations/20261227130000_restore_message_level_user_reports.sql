-- Restore message-level user reporting and route all moderation writes
-- through audited administrator RPCs.
begin;

alter table public.user_reports
  add column if not exists message_id uuid;

do $block$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.user_reports'::regclass
      and conname = 'user_reports_message_id_fkey'
  ) then
    alter table public.user_reports
      add constraint user_reports_message_id_fkey
      foreign key (message_id) references public.messages(id) on delete set null;
  end if;
end;
$block$;

create index if not exists user_reports_message_id_idx
  on public.user_reports (message_id)
  where message_id is not null;

create unique index if not exists user_reports_reporter_message_unique
  on public.user_reports (reporter_id, message_id)
  where message_id is not null;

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
          or
          (c.seller_id = user_reports.reporter_id and c.buyer_id = user_reports.reported_user_id)
        )
    )
    and (
      message_id is null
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

revoke insert, update, delete on table public.user_reports
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_reports'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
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
$block$;

grant insert (reporter_id, reported_user_id, conversation_id, message_id, reason)
  on table public.user_reports to authenticated;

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
     or p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;

  select * into v_report
  from public.user_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'User report was not found' using errcode = 'P0002';
  end if;

  if v_report.status not in ('open', 'reviewing') then
    raise exception 'Only open or reviewing reports can be updated'
      using errcode = '23514';
  end if;

  update public.user_reports
     set status = p_status
   where id = p_report_id;

  insert into public.admin_audit_logs (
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

alter function public.admin_update_user_report(uuid, text) owner to postgres;
revoke all on function public.admin_update_user_report(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_update_user_report(uuid, text)
  to authenticated;

create or replace function public.admin_record_user_warning(
  p_report_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_report public.user_reports%rowtype;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes, '')), '');
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_report_id is null or pg_catalog.length(coalesce(v_notes, '')) > 1000 then
    raise exception 'A valid report and note are required' using errcode = '22023';
  end if;

  select * into v_report
  from public.user_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'User report was not found' using errcode = 'P0002';
  end if;

  insert into public.admin_audit_logs (
    admin_id, report_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    v_report.id,
    v_report.reported_user_id,
    'warning_recorded',
    coalesce(v_notes, 'Warning recorded for review')
  );

  return pg_catalog.jsonb_build_object(
    'report_id', v_report.id,
    'target_user_id', v_report.reported_user_id,
    'action', 'warning_recorded'
  );
end;
$function$;

alter function public.admin_record_user_warning(uuid, text) owner to postgres;
revoke all on function public.admin_record_user_warning(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_record_user_warning(uuid, text)
  to authenticated;

commit;
