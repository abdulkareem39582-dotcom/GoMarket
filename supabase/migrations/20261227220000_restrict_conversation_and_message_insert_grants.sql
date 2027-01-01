-- Keep conversation identity and message creation metadata under database control.
-- Retain only the browser operations used by the current chat client.

revoke all on table public.conversations from public, anon, authenticated;
grant select on table public.conversations to authenticated;
revoke insert on table public.messages from public, anon, authenticated;

-- Table-level REVOKE does not remove legacy column-level grants.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct table_name, grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('conversations', 'messages')
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and (
        -- Revoke every legacy column-level conversation UPDATE and INSERT
        -- grant before adding back only the approved participant columns.
        (table_name = 'conversations' and privilege_type in ('UPDATE', 'INSERT'))
        -- Likewise, remove every message INSERT column grant before restoring
        -- the exact sender-controlled fields below.
        or (table_name = 'messages' and privilege_type = 'INSERT')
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

-- Reapply the approved browser INSERT allowlists after legacy column grants are revoked.
grant insert (buyer_id, listing_id, seller_id)
  on table public.conversations to authenticated;

-- Chat participants can still send normal messages and update read_at through
-- the existing narrow column grant; RLS continues to enforce sender/participant checks.
grant insert (conversation_id, sender_id, body, image_url, audio_url, reply_to_id)
  on table public.messages to authenticated;

