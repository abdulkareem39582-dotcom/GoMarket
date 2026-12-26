-- Keep listing identity and lifecycle timestamps under database control.
-- Seller ownership remains enforced by the existing RLS policies and triggers.
begin;

-- Remove table-wide grants first; explicit per-column seller grants remain in place.
revoke insert, update on table public.listings from authenticated;

-- Re-grant only the fields used by seller listing creation and editing.
grant insert (user_id, title, price, currency, city, category, condition, description, photo_urls, details)
  on table public.listings to authenticated;
grant update (title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency)
  on table public.listings to authenticated;

revoke insert (id, created_at, updated_at, expires_at)
  on table public.listings from authenticated;
revoke update (id, created_at, updated_at)
  on table public.listings from authenticated;

-- Status transitions reactivate a listing with a server-calculated 30-day expiry.
create or replace function public.refresh_listing_expiry_on_reactivation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

-- Sellers may request a renewal, but the database chooses the actual expiry.
-- RLS still applies because this trigger function is SECURITY INVOKER.
create or replace function public.guard_listing_expiry_write()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if auth.uid() is not null
     and new.expires_at is distinct from old.expires_at then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

drop trigger if exists listings_guard_expiry_write on public.listings;
create trigger listings_guard_expiry_write
before update of expires_at on public.listings
for each row execute function public.guard_listing_expiry_write();

-- SECURITY INVOKER: the caller's RLS policies and column grants remain in force.
create or replace function public.renew_listing(p_listing_id uuid)
returns public.listings
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  renewed_listing public.listings;
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.listings
     set expires_at = pg_catalog.now()
   where id = p_listing_id
     and user_id = actor_id
  returning * into renewed_listing;

  if not found then
    raise exception 'Listing not found or not owned by caller' using errcode = 'P0002';
  end if;

  return renewed_listing;
end;
$function$;

revoke all on function public.renew_listing(uuid) from public, anon;
grant execute on function public.renew_listing(uuid) to authenticated;

commit;
