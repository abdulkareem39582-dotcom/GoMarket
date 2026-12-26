-- Anonymous users may browse listings but must never mutate them.
-- Authenticated sellers keep only the CRUD privileges required by the UI;
-- table maintenance and trigger/reference privileges are not needed by clients.
begin;

revoke insert, update, delete, truncate, references, trigger, maintain
  on table public.listings
  from public, anon;

revoke truncate, references, trigger, maintain
  on table public.listings
  from authenticated;

-- Table-level REVOKE does not remove column-level grants.
do $block$
declare
  v_grant record;
  v_grantee text;
begin
  for v_grant in
    select column_name, grantee, privilege_type
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listings'
      and (
        (grantee in ('PUBLIC', 'anon') and privilege_type in ('INSERT', 'UPDATE', 'REFERENCES'))
        or (grantee = 'authenticated' and privilege_type = 'REFERENCES')
      )
  loop
    v_grantee := case
      when v_grant.grantee = 'PUBLIC' then 'PUBLIC'
      else pg_catalog.quote_ident(v_grant.grantee)
    end;
    execute pg_catalog.format(
      'revoke %s (%I) on table public.listings from %s',
      v_grant.privilege_type,
      v_grant.column_name,
      v_grantee
    );
  end loop;
end;
$block$;

commit;
