-- Remove redundant checks introduced while reconciling the core listing constraints.
-- Existing canonical price/condition/currency/status checks remain in place.
begin;
alter table public.listings drop constraint if exists listings_price_nonnegative_check;
alter table public.listings drop constraint if exists listings_condition_allowed_check;
alter table public.listings drop constraint if exists listings_currency_allowed_check;
alter table public.listings drop constraint if exists listings_status_allowed_check;
commit;
