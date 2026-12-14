-- Keep listing identity and lifecycle timestamps under database control.
-- Seller ownership remains enforced by the existing RLS policies and triggers.
begin;

revoke insert (id, created_at, updated_at, expires_at)
  on table public.listings from authenticated;
revoke update (id, created_at, updated_at, expires_at)
  on table public.listings from authenticated;

-- Status transitions may reactivate a listing, but clients cannot choose its expiry.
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

-- Renewal is the only seller-facing operation that can extend expiry.
-- SECURITY DEFINER is narrowly scoped and ownership is checked explicitly.
create or replace function public.renew_listing(p_listing_id uuid)
returns public.listings
language plpgsql
security definer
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
     set status = 'active',
         expires_at = pg_catalog.now() + interval '30 days'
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
