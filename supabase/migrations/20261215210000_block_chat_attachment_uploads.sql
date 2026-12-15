-- Prevent participants from uploading chat attachments after either side blocks the other.
-- Message INSERT policies already enforce this rule; Storage must enforce it too.
begin;

drop policy if exists "Users upload chat audio to their own folder" on storage.objects;
create policy "Users upload chat audio to their own folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'chat-audio'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.conversations c
    where c.id::text = (storage.foldername(name))[2]
      and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
      and not exists (
        select 1
        from public.user_blocks b
        where (b.blocker_id = c.buyer_id and b.blocked_id = c.seller_id)
           or (b.blocker_id = c.seller_id and b.blocked_id = c.buyer_id)
      )
  )
);

drop policy if exists "Users upload chat photos to their own folder" on storage.objects;
create policy "Users upload chat photos to their own folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'chat-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1
    from public.conversations c
    where c.id::text = (storage.foldername(name))[2]
      and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
      and not exists (
        select 1
        from public.user_blocks b
        where (b.blocker_id = c.buyer_id and b.blocked_id = c.seller_id)
           or (b.blocker_id = c.seller_id and b.blocked_id = c.buyer_id)
      )
  )
);


-- A block also revokes the other participant's access to private contact details.
drop policy if exists "Owners and chat participants can view contact details" on public.user_contact_details;
drop policy if exists "Owners and unblocked chat participants can view contact details" on public.user_contact_details;
create policy "Owners and unblocked chat participants can view contact details"
on public.user_contact_details
for select
to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1
    from public.conversations c
    where (
      (c.buyer_id = (select auth.uid()) and c.seller_id = user_contact_details.user_id)
      or
      (c.seller_id = (select auth.uid()) and c.buyer_id = user_contact_details.user_id)
    )
    and not exists (
      select 1
      from public.user_blocks b
      where (b.blocker_id = c.buyer_id and b.blocked_id = c.seller_id)
         or (b.blocker_id = c.seller_id and b.blocked_id = c.buyer_id)
    )
  )
);

commit;
