-- Tighten the seller review INSERT policy.
-- A buyer may review only the seller in the same conversation and sold listing.
drop policy if exists "Eligible buyers can review sellers" on public.seller_reviews;

create policy "Eligible buyers can review sellers"
on public.seller_reviews
for insert
to authenticated
with check (
  reviewer_id = (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    join public.listings l on l.id = c.listing_id
    where c.id = seller_reviews.conversation_id
      and c.buyer_id = (select auth.uid())
      and c.seller_id = seller_reviews.seller_id
      and l.user_id = seller_reviews.seller_id
      and l.id = seller_reviews.listing_id
      and l.status = 'sold'
  )
);
