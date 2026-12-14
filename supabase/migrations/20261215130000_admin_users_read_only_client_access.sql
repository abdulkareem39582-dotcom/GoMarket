-- Admin allowlist membership and moderation state are read-only to browser clients.
-- Membership and moderation changes must be performed by trusted administrative operations.

begin;

revoke all privileges on table public.admin_users from public, anon, authenticated;
grant select on table public.admin_users to authenticated;

-- user_moderation has an admin-only SELECT policy. All writes are performed by
-- trusted server-side moderation operations, never directly by browser clients.
revoke all privileges on table public.user_moderation from public, anon, authenticated;
grant select on table public.user_moderation to authenticated;

-- Table-level REVOKE does not remove column-level grants. Remove residual
-- INSERT/UPDATE/REFERENCES grants for browser roles on both protected tables.
do $block$
declare
  v_grant record;
  v_grantee text;
begin
  for v_grant in
    select table_name, column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('admin_users', 'user_moderation')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE', 'REFERENCES')
  loop
    v_grantee := case
      when v_grant.grantee = 'PUBLIC' then 'PUBLIC'
      else pg_catalog.quote_ident(v_grant.grantee)
    end;
    execute pg_catalog.format(
      'revoke %s (%I) on table public.%I from %s',
      v_grant.privilege_type,
      v_grant.column_name,
      v_grant.table_name,
      v_grantee
    );
  end loop;
end;
$block$;

commit;
