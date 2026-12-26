-- A sender may create a message, but only the recipient may mark it as seen.
-- Keep read_at NULL on INSERT; the separate UPDATE policy authorizes recipients.
drop policy if exists "Participants can send messages as themselves" on public.messages;
create policy "Participants can send messages as themselves"
on public.messages
for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and read_at is null
  and exists (
    select 1
    from public.conversations c
    where c.id = messages.conversation_id
      and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
      and not exists (
        select 1
        from public.user_blocks b
        where (b.blocker_id = c.buyer_id and b.blocked_id = c.seller_id)
           or (b.blocker_id = c.seller_id and b.blocked_id = c.buyer_id)
      )
  )
);
