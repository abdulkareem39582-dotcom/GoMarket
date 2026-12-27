-- Allow only reporter-supplied fields on user report creation.
-- IDs, timestamps and moderation status are database-managed.
begin;

revoke insert on table public.user_reports from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_reports'
      and privilege_type = 'INSERT'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and (
        grantee in ('PUBLIC', 'anon')
        or column_name not in ('reporter_id', 'reported_user_id', 'reason', 'conversation_id', 'message_id')
      )
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.user_reports from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.user_reports from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

grant insert (reporter_id, reported_user_id, reason, conversation_id)
  on table public.user_reports to authenticated;

-- Staging has message_id while production does not yet; preserve the narrow
-- optional column grant where that column already exists without assuming it.
do $block$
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
$block$;

commit;
