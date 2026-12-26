-- Protect profile avatars stored in listing-photos from listing-photo cleanup.
-- The existing shared-photo guard scans listings; profile avatars share this bucket
-- and must also count as live references. Avatar changes use the same advisory lock
-- as Storage deletion to close the update/delete race.
begin;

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
  )
  and not exists (
    select 1
    from public.profiles as profile
    where pg_catalog.strpos(coalesce(profile.avatar_url, ''), p_name) > 0
  );
end;
$function$;

alter function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  owner to postgres;
revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  from public, anon, authenticated, service_role;
grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  to authenticated;

create or replace function listing_photo_guard.guard_profile_avatar_reference_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_new_path text;
  v_old_path text;
  v_lock_path text;
  v_lock_paths text[];
begin
  v_new_path := (pg_catalog.regexp_match(
    coalesce(new.avatar_url, ''),
    '/storage/v1/object/public/listing-photos/([^?#]+)'
  ))[1];

  if tg_op = 'UPDATE' then
    v_old_path := (pg_catalog.regexp_match(
      coalesce(old.avatar_url, ''),
      '/storage/v1/object/public/listing-photos/([^?#]+)'
    ))[1];
  end if;

  select coalesce(pg_catalog.array_agg(paths.path order by paths.path), array[]::text[])
    into v_lock_paths
  from (
    select distinct path
    from pg_catalog.unnest(array[v_old_path, v_new_path]) as candidates(path)
    where path is not null and path <> ''
  ) as paths;

  foreach v_lock_path in array v_lock_paths loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('listing-photos:' || v_lock_path, 0)
    );
  end loop;

  if v_new_path is not null then
    if coalesce((storage.foldername(v_new_path))[1], '') <> new.id::text
       or coalesce(pg_catalog.array_length(storage.foldername(v_new_path), 1), 0) <> 1 then
      raise exception 'A profile avatar must be stored in the profile owner folder'
        using errcode = '42501';
    end if;

    if not exists (
      select 1
      from storage.objects as object_row
      where object_row.bucket_id = 'listing-photos'
        and object_row.name = v_new_path
    ) then
      raise exception 'The profile avatar object is no longer available'
        using errcode = '23503';
    end if;
  end if;

  return new;
end;
$function$;

alter function listing_photo_guard.guard_profile_avatar_reference_change()
  owner to postgres;
revoke all on function listing_photo_guard.guard_profile_avatar_reference_change()
  from public, anon, authenticated, service_role;

drop trigger if exists profiles_guard_avatar_photo_reference_changes on public.profiles;
create trigger profiles_guard_avatar_photo_reference_changes
  before insert or update of avatar_url on public.profiles
  for each row execute function listing_photo_guard.guard_profile_avatar_reference_change();

commit;
