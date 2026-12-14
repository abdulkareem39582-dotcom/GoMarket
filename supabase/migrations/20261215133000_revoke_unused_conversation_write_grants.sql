-- Conversation rows are created by buyers and read by participants/admins.
-- No browser workflow updates or deletes conversation rows; message lifecycle is
-- managed through the messages table and trusted database triggers.

begin;

revoke update, delete on table public.conversations from public, anon, authenticated;

commit;
