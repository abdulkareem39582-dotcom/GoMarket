-- Close residual table-level privileges on internal moderation/support tables.
-- Keep only the columns required by the public support-ticket submission form.

begin;

revoke truncate, trigger, references
  on table public.listing_risk_flags
  from public, anon, authenticated;

revoke truncate, trigger, references
  on table public.support_tickets
  from public, anon, authenticated;

-- Remove broad table-level INSERT and any pre-existing column-level INSERT
-- grants, then grant only the five fields submitted by SupportCenter.jsx.
revoke insert on table public.support_tickets from public, anon, authenticated;

do $block$
declare
  v_column record;
begin
  for v_column in
    select column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'support_tickets'
      and privilege_type = 'INSERT'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_column.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke insert (%I) on table public.support_tickets from PUBLIC',
        v_column.column_name
      );
    else
      execute pg_catalog.format(
        'revoke insert (%I) on table public.support_tickets from %I',
        v_column.column_name, v_column.grantee
      );
    end if;
  end loop;
end;
$block$;

grant insert (user_id, email, subject, category, message)
  on table public.support_tickets to authenticated;

commit;
