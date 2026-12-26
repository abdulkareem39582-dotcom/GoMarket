-- Keep browser table privileges aligned with each table's RLS access model.
begin;

revoke all on table public.favorites from anon, authenticated;
grant select, insert, delete on table public.favorites to authenticated;

revoke all on table public.listing_views from anon, authenticated;
grant insert on table public.listing_views to anon, authenticated;
grant select on table public.listing_views to authenticated;

revoke all on table public.seller_reviews from anon, authenticated;
grant select on table public.seller_reviews to anon, authenticated;
grant insert on table public.seller_reviews to authenticated;

commit;
