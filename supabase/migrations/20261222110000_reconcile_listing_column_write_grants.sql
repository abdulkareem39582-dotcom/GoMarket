-- Reconcile legacy column-level write grants on listings.
-- Table-level REVOKE does not remove separately granted column privileges.
-- Restore only the seller fields supported by the current listing workflow.
begin;

revoke insert, update on table public.listings
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listings'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

grant insert (
  user_id, title, price, currency, city, category, condition, description, photo_urls, details
) on table public.listings to authenticated;

grant update (
  title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency
) on table public.listings to authenticated;

commit;
