-- Keep a newly inserted chat message unread until the recipient marks it read.
-- This matches the staging RLS invariant and provides defense in depth alongside
-- the column-level INSERT allowlist that excludes client-supplied read_at.
begin;

alter policy "Participants can send messages as themselves"
on public.messages
with check (
  sender_id = (select auth.uid())
  and read_at is null
  and exists (
    select 1
    from public.conversations c
    where c.id = messages.conversation_id
      and (
        (select auth.uid()) = c.buyer_id
        or (select auth.uid()) = c.seller_id
      )
      and not exists (
        select 1
        from public.user_blocks b
        where
          (b.blocker_id = c.buyer_id and b.blocked_id = c.seller_id)
          or (b.blocker_id = c.seller_id and b.blocked_id = c.buyer_id)
      )
  )
);

commit;
