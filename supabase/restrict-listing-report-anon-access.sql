-- The report table is never available to anonymous API callers.
revoke all on table public.listing_reports from anon;
grant select, insert, update on table public.listing_reports to authenticated;
