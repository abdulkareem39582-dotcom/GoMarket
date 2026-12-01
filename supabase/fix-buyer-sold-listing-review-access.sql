-- Allow buyers to read a sold listing only when they have an existing conversation for it.
-- This lets the buyer select the completed transaction in the seller-review form
-- without making all sold listings public.
drop policy if exists "Active listings are public" on public.listings;
drop policy if exists "Active listings and buyer conversation listings are visible" on public.listings;
create policy "Active listings and buyer conversation listings are visible"
on public.listings
for select
to public
using (
  status = 'active'
  or user_id = (select auth.uid())
  or exists (
    select 1
    from public.conversations c
    where c.listing_id = listings.id
      and c.buyer_id = (select auth.uid())
  )
);
