-- Tighten chat and report API privileges to match the UI and atomic admin RPCs.
-- RLS remains the row-level boundary; column grants additionally limit mutable fields.

begin;

-- Chat conversations are created by authenticated buyers and then read by
-- either participant. The browser has no conversation update/delete workflow.
revoke all privileges on table public.conversations from public, anon, authenticated;
grant select on table public.conversations to authenticated;
grant insert (listing_id, buyer_id, seller_id) on table public.conversations to authenticated;

-- Message content is immutable after insertion. The only browser-side update
-- is marking a received message as read; the existing trigger protects all
-- other message columns and RLS limits the update to the other participant.
revoke all privileges on table public.messages from public, anon, authenticated;
grant select, delete on table public.messages to authenticated;
grant insert (conversation_id, sender_id, body, image_url, audio_url, reply_to_id)
  on table public.messages to authenticated;
grant update (read_at) on table public.messages to authenticated;

-- Reactions can be read by chat participants, added as the current user,
-- and removed by their owner. There is no browser-side update workflow.
revoke all privileges on table public.message_reactions from public, anon, authenticated;
grant select, delete on table public.message_reactions to authenticated;
grant insert (message_id, user_id, reaction) on table public.message_reactions to authenticated;

-- Reports are submitted and read by their reporter; admins read them through
-- the existing admin SELECT policies and make decisions only through the
-- audited SECURITY DEFINER RPCs. Remove the legacy direct UPDATE policies.
revoke all privileges on table public.user_reports from public, anon, authenticated;
grant select on table public.user_reports to authenticated;
grant insert (reporter_id, reported_user_id, conversation_id, reason)
  on table public.user_reports to authenticated;
drop policy if exists "Admins can update user reports" on public.user_reports;

revoke all privileges on table public.listing_reports from public, anon, authenticated;
grant select on table public.listing_reports to authenticated;
grant insert (listing_id, reporter_id, reason, details)
  on table public.listing_reports to authenticated;
drop policy if exists "Admins can update listing reports" on public.listing_reports;

commit;
