-- Conversation metadata is immutable to browser clients after creation.
-- Message lifecycle belongs in public.messages; server-side service access is preserved.
begin;

revoke update, delete on table public.conversations
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level UPDATE grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'conversations'
      and privilege_type = 'UPDATE'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke update (%I) on table public.conversations from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke update (%I) on table public.conversations from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

commit;
