-- Conservatively retain photos referenced as raw paths inside legacy JSON details.
create or replace function listing_photo_guard.can_delete_unreferenced_listing_photo(
  p_bucket_id text,
  p_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null
     or p_bucket_id is distinct from 'listing-photos'
     or p_name is null
     or p_name = ''
     or coalesce((storage.foldername(p_name))[1], '') <> v_user_id::text
     or coalesce(pg_catalog.array_length(storage.foldername(p_name), 1), 0) <> 1 then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('listing-photos:' || p_name, 0)
  );

  return not exists (
    select 1
    from public.listings as listing
    where p_name = any(
      listing_photo_guard.listing_photo_storage_paths(listing.photo_urls, listing.details)
    )
       or exists (
         select 1
         from pg_catalog.unnest(coalesce(listing.photo_urls, array[]::text[])) as photo(value)
         where pg_catalog.strpos(coalesce(photo.value, ''), p_name) > 0
       )
       or pg_catalog.strpos(coalesce(listing.details, '{}'::jsonb)::text, p_name) > 0
  );
end;
$$;

alter function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) owner to postgres;
revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) from public, anon, authenticated, service_role;
grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) to authenticated;
