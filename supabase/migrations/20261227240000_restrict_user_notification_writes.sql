-- Notifications are created by trusted database functions; browsers only read
-- their own rows and mark them read.
begin;

revoke all on table public.user_notifications from public, anon, authenticated;
grant select on table public.user_notifications to authenticated;

-- Remove legacy column-level INSERT grants and all UPDATE grants except read_at
-- for authenticated users. Table-level REVOKE does not remove column grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_notifications'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and (
        privilege_type = 'INSERT'
        or (
          privilege_type = 'UPDATE'
          and not (grantee = 'authenticated' and column_name = 'read_at')
        )
      )
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_notifications from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_notifications from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

grant update (read_at) on table public.user_notifications to authenticated;

commit;
