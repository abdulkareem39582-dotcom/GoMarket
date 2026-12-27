-- Profiles are created by the trusted auth.users trigger, not by browser INSERT.
-- This prevents a user from recreating an orphaned profile with forged trust flags.
begin;

revoke insert on table public.profiles from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'profiles'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type = 'INSERT'
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.profiles from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.profiles from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

drop policy if exists "Users can insert their own profile" on public.profiles;

commit;
