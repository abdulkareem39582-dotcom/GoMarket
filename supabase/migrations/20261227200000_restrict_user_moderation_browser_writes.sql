-- User moderation is readable by admins only; all writes go through trusted server-side paths.
revoke insert, update, delete, truncate, references, trigger, maintain
  on table public.user_moderation from public, anon, authenticated, service_role;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_moderation'
      and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
      and privilege_type in ('INSERT', 'UPDATE', 'REFERENCES')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_moderation from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.user_moderation from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Admin visibility remains governed by the existing admin-only SELECT RLS policy.
grant select on table public.user_moderation to authenticated;

