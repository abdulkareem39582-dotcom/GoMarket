-- Prevent sellers from deleting listing-photo objects while any listing references them.
-- Listing writes and Storage DELETE checks share per-object transaction locks to
-- prevent a concurrent listing from attaching a photo after the reference scan.

begin;

create schema if not exists listing_photo_guard authorization postgres;
grant usage on schema listing_photo_guard to authenticated;

create or replace function listing_photo_guard.listing_photo_storage_paths(
  p_photo_urls text[],
  p_details jsonb
)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $function$
  select coalesce(pg_catalog.array_agg(distinct paths.path), array[]::text[])
  from (
    select (pg_catalog.regexp_match(
      url,
      '/storage/v1/object/public/listing-photos/([^?#]+)'
    ))[1] as path
    from pg_catalog.unnest(coalesce(p_photo_urls, array[]::text[])) as urls(url)

    union all

    select matches.parts[1] as path
    from pg_catalog.regexp_matches(
      coalesce(p_details, '{}'::jsonb)::text,
      '/storage/v1/object/public/listing-photos/([^"[:space:]?#]+)',
      'g'
    ) as matches(parts)
  ) as paths
  where paths.path is not null and paths.path <> ''
$function$;

create or replace function listing_photo_guard.guard_listing_photo_reference_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_new_paths text[];
  v_old_paths text[] := array[]::text[];
  v_path text;
begin
  v_new_paths := listing_photo_guard.listing_photo_storage_paths(new.photo_urls, new.details);

  if tg_op = 'UPDATE' then
    v_old_paths := listing_photo_guard.listing_photo_storage_paths(old.photo_urls, old.details);
  end if;

  foreach v_path in array v_new_paths loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('listing-photos:' || v_path, 0)
    );

    if not (v_path = any(v_old_paths))
       and not exists (
         select 1
         from storage.objects as object_row
         where object_row.bucket_id = 'listing-photos'
           and object_row.name = v_path
       ) then
      raise exception 'A listing photo is no longer available. Please upload it again.'
        using errcode = '23503';
    end if;
  end loop;

  return new;
end;
$function$;

create or replace function listing_photo_guard.can_delete_unreferenced_listing_photo(
  p_bucket_id text,
  p_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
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
$function$;

alter function listing_photo_guard.listing_photo_storage_paths(text[], jsonb) owner to postgres;
alter function listing_photo_guard.guard_listing_photo_reference_changes() owner to postgres;
alter function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) owner to postgres;

revoke all on function listing_photo_guard.listing_photo_storage_paths(text[], jsonb) from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.guard_listing_photo_reference_changes() from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) from public, anon, authenticated, service_role;
grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) to authenticated;

drop trigger if exists guard_listing_photo_reference_changes on public.listings;
create trigger guard_listing_photo_reference_changes
before insert or update of photo_urls, details
on public.listings
for each row
execute function listing_photo_guard.guard_listing_photo_reference_changes();

drop policy if exists "Users delete photos in their own folder" on storage.objects;
drop policy if exists "Users delete unreferenced listing photos in their own folder" on storage.objects;
create policy "Users delete unreferenced listing photos in their own folder"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'listing-photos'
  and listing_photo_guard.can_delete_unreferenced_listing_photo(bucket_id, name)
);

commit;
