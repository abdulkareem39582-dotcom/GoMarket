-- Align production listing reactivation expiry with the reviewed staging behavior.
-- Every transition into active receives a fresh 30-day period. The seller-facing
-- expiry-write guard remains in place and arbitrary timestamps are never accepted.
begin;

create or replace function public.refresh_listing_expiry_on_reactivation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

alter function public.refresh_listing_expiry_on_reactivation() owner to postgres;
revoke all on function public.refresh_listing_expiry_on_reactivation()
  from public, anon, authenticated;

drop trigger if exists listings_refresh_expiry on public.listings;
create trigger listings_refresh_expiry
before insert or update of status on public.listings
for each row execute function public.refresh_listing_expiry_on_reactivation();

commit;
