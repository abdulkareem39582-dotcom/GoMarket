-- Enable Realtime changes for conversation inbox updates.
-- messages is already published in production; conversations is the missing
-- publication member needed for new conversation/inbox state updates.
begin;

do $block$
begin
  if not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end;
$block$;

commit;
