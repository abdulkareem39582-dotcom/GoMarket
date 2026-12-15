-- Hide conversation metadata as soon as either participant blocks the other.
-- The same relationship is already enforced for messages and chat attachments.
begin;

drop policy if exists "Participants can view conversations" on public.conversations;
drop policy if exists "Unblocked participants can view conversations" on public.conversations;

create policy "Unblocked participants can view conversations"
on public.conversations
for select
to authenticated
using (
  (auth.uid() = buyer_id or auth.uid() = seller_id)
  and not exists (
    select 1
    from public.user_blocks b
    where (b.blocker_id = conversations.buyer_id and b.blocked_id = conversations.seller_id)
       or (b.blocker_id = conversations.seller_id and b.blocked_id = conversations.buyer_id)
  )
);

commit;
