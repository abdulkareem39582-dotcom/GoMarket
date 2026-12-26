-- Restrict user report writes to the reporter-supplied fields.
-- Moderation state and report identity are managed by protected admin RPCs.
begin;

revoke insert, update, delete
  on table public.user_reports
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level grants.
do $block$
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
$block$;

-- Keep SELECT under the existing reporter/admin RLS policy. Report IDs,
-- timestamps and moderation status retain their database defaults.
grant insert (reporter_id, reported_user_id, conversation_id, reason, message_id)
  on table public.user_reports to authenticated;

commit;
