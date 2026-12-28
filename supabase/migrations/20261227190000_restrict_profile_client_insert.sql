-- Profiles are created by the trusted auth.users trigger, not by browser INSERT.
-- This prevents a user from recreating an orphaned profile with forged trust flags.

-- Fail closed unless the trusted signup trigger still creates profiles.
do $profile_creation_preflight$
declare
  v_function_oid oid := to_regprocedure('public.handle_new_user()');
begin
  if v_function_oid is null or not exists (
    select 1
    from pg_proc p
    join pg_roles owner_role on owner_role.oid = p.proowner
    where p.oid = v_function_oid
      and p.prosecdef
      and owner_role.rolname = 'postgres'
      and p.proconfig @> array['search_path=""']::text[]
      and p.prosrc ilike '%insert into public.profiles%'
  ) then
    raise exception 'Trusted profile-creation function is missing or no longer has its expected security boundary';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'on_auth_user_created'
      and t.tgfoid = v_function_oid
      and t.tgenabled = 'O'
      and not t.tgisinternal
  ) then
    raise exception 'Enabled auth.users profile-creation trigger is missing';
  end if;
end;
$profile_creation_preflight$;

revoke insert, delete on table public.profiles from public, anon, authenticated;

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

