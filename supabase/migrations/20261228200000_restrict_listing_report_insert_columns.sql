-- Keep listing report creation limited to fields supplied by the reporting user.
-- IDs, timestamps and moderation status remain database-managed.
begin;

revoke insert on table public.listing_reports
  from public, anon, authenticated;

-- Table-level REVOKE does not remove legacy column-level INSERT grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listing_reports'
      and privilege_type = 'INSERT'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.listing_reports from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke INSERT (%I) on table public.listing_reports from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Matches the existing ReportListing.jsx submission payload and staging grants.
grant insert (reporter_id, listing_id, reason, details)
  on table public.listing_reports to authenticated;

commit;
