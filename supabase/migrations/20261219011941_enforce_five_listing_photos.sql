-- Enforce GoMarket's five-photo listing limit at the database boundary.
-- The existing production listings were audited before preparing this constraint.
begin;

alter table public.listings
  drop constraint if exists listings_photo_count_max;

alter table public.listings
  add constraint listings_photo_count_max
  check (coalesce(cardinality(photo_urls), 0) <= 5) not valid;

alter table public.listings
  validate constraint listings_photo_count_max;

commit;
