-- Browser clients may inspect only their own admin grant; they must never manage membership.
-- Preserve service_role access for controlled server-side administration.

begin;

alter table public.admin_users enable row level security;

revoke all privileges on table public.admin_users
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level grants. Remove those too.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'admin_users'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke all (%I) on table public.admin_users from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke all (%I) on table public.admin_users from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Authenticated users may read only their own row under the existing RLS policy.
grant select on table public.admin_users to authenticated;

commit;
