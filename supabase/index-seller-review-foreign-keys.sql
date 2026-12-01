-- Index seller_reviews foreign keys for efficient joins and deletes.
create index if not exists seller_reviews_listing_id_idx
  on public.seller_reviews (listing_id);

create index if not exists seller_reviews_reviewer_id_idx
  on public.seller_reviews (reviewer_id);
