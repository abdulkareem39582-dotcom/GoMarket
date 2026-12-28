-- Align favorite and listing-view browser privileges with the staging access model.
-- Preserve only the operations used by the current marketplace UI.

revoke all on table public.favorites from public, anon, authenticated;
grant select, delete on table public.favorites to authenticated;
revoke all on table public.listing_views from public, anon, authenticated;
grant select on table public.listing_views to authenticated;

-- Table-level REVOKE does not remove legacy column-level grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct table_name, grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('favorites', 'listing_views')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and (
        (table_name = 'favorites' and privilege_type in ('INSERT', 'UPDATE'))
        or (
          table_name = 'listing_views'
          and (
            privilege_type in ('INSERT', 'UPDATE')
            or (privilege_type = 'SELECT' and grantee in ('PUBLIC', 'anon'))
          )
        )
      )
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.%I from PUBLIC',
        v_grant.privilege_type, v_grant.column_name, v_grant.table_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.%I from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.table_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Reapply only the client-controlled fields after removing legacy column grants.
grant insert (user_id, listing_id) on table public.favorites to authenticated;
grant insert (listing_id, visitor_key) on table public.listing_views to anon, authenticated;

