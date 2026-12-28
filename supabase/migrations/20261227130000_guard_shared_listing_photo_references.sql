-- Consolidated forward migration for shared listing-photo and profile-avatar references.
-- This intentionally uses a new forward version rather than replaying older migration IDs.
-- Listing writes, avatar writes and Storage deletion serialize on the same per-object advisory lock.

create schema if not exists listing_photo_guard authorization postgres;
alter schema listing_photo_guard owner to postgres;
revoke all on schema listing_photo_guard from public, anon, authenticated, service_role;
grant usage on schema listing_photo_guard to authenticated;

-- Storage public URLs percent-encode object names. Decode the captured path before
-- comparing it with storage.objects.name, which stores the decoded bucket-relative key.
create or replace function listing_photo_guard.decode_url_path(p_value text)
returns text
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $function$
declare
  v_result bytea := ''::bytea;
  v_character text;
  v_hex text;
  v_index integer := 1;
  v_length integer := pg_catalog.char_length(p_value);
begin
  while v_index <= v_length loop
    v_character := pg_catalog.substr(p_value, v_index, 1);
    if v_character = '%' and v_index + 2 <= v_length then
      v_hex := pg_catalog.substr(p_value, v_index + 1, 2);
      if v_hex ~ '^[0-9A-Fa-f]{2}$' then
        v_result := v_result || pg_catalog.decode(v_hex, 'hex');
        v_index := v_index + 3;
        continue;
      end if;
    end if;
    -- '+' is literal in a URL path; only percent escapes are decoded.
    v_result := v_result || pg_catalog.convert_to(v_character, 'UTF8');
    v_index := v_index + 1;
  end loop;
  return pg_catalog.convert_from(v_result, 'UTF8');
end;
$function$;

alter function listing_photo_guard.decode_url_path(text) owner to postgres;
revoke all on function listing_photo_guard.decode_url_path(text)
  from public, anon, authenticated, service_role;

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
  select coalesce(pg_catalog.array_agg(distinct listing_photo_guard.decode_url_path(paths.path) order by listing_photo_guard.decode_url_path(paths.path)), array[]::text[])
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

    -- Preserve legacy references, but validate every newly attached path.
    if not (v_path = any(v_old_paths)) then
      if coalesce((storage.foldername(v_path))[1], '') <> new.user_id::text
         or coalesce(pg_catalog.array_length(storage.foldername(v_path), 1), 0) <> 1 then
        raise exception 'Listing photos must be stored in the listing owner folder'
          using errcode = '42501';
      end if;

      if not exists (
        select 1
        from storage.objects as object_row
        where object_row.bucket_id = 'listing-photos'
          and object_row.name = v_path
      ) then
        raise exception 'A listing photo is no longer available. Please upload it again.'
          using errcode = '23503';
      end if;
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

  -- SECURITY DEFINER ensures hidden and non-public listings are included.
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
  v_new_path := listing_photo_guard.decode_url_path((pg_catalog.regexp_match(
    coalesce(new.avatar_url, ''),
    '/storage/v1/object/public/listing-photos/([^?#]+)'
  ))[1]);

  if tg_op = 'UPDATE' then
    v_old_path := listing_photo_guard.decode_url_path((pg_catalog.regexp_match(
      coalesce(old.avatar_url, ''),
      '/storage/v1/object/public/listing-photos/([^?#]+)'
    ))[1]);
  end if;

  -- Acquire old/new locks in stable order to avoid deadlocks between profile updates.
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

alter function listing_photo_guard.listing_photo_storage_paths(text[], jsonb) owner to postgres;
alter function listing_photo_guard.guard_listing_photo_reference_changes() owner to postgres;
alter function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) owner to postgres;
alter function listing_photo_guard.guard_profile_avatar_reference_change() owner to postgres;

revoke all on function listing_photo_guard.listing_photo_storage_paths(text[], jsonb)
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.guard_listing_photo_reference_changes()
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.guard_profile_avatar_reference_change()
  from public, anon, authenticated, service_role;
grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  to authenticated;

drop trigger if exists guard_listing_photo_reference_changes on public.listings;
create trigger guard_listing_photo_reference_changes
  before insert or update of photo_urls, details
  on public.listings
  for each row execute function listing_photo_guard.guard_listing_photo_reference_changes();

drop trigger if exists profiles_guard_avatar_photo_reference_changes on public.profiles;
create trigger profiles_guard_avatar_photo_reference_changes
  before insert or update of avatar_url
  on public.profiles
  for each row execute function listing_photo_guard.guard_profile_avatar_reference_change();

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

 then
        v_result := v_result || pg_catalog.decode(v_hex, 'hex');
        v_index := v_index + 3;
        continue;
      end if;
    end if;
    v_result := v_result || pg_catalog.convert_to(v_character, 'UTF8');
    v_index := v_index + 1;
  end loop;
  return pg_catalog.convert_from(v_result, 'UTF8');
end;
$function$;

alter function listing_photo_guard.decode_url_path(text) owner to postgres;
revoke all on function listing_photo_guard.decode_url_path(text)
  from public, anon, authenticated, service_role;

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
  select coalesce(pg_catalog.array_agg(distinct paths.path order by paths.path), array[]::text[])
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

    -- Preserve legacy references, but validate every newly attached path.
    if not (v_path = any(v_old_paths)) then
      if coalesce((storage.foldername(v_path))[1], '') <> new.user_id::text
         or coalesce(pg_catalog.array_length(storage.foldername(v_path), 1), 0) <> 1 then
        raise exception 'Listing photos must be stored in the listing owner folder'
          using errcode = '42501';
      end if;

      if not exists (
        select 1
        from storage.objects as object_row
        where object_row.bucket_id = 'listing-photos'
          and object_row.name = v_path
      ) then
        raise exception 'A listing photo is no longer available. Please upload it again.'
          using errcode = '23503';
      end if;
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

  -- SECURITY DEFINER ensures hidden and non-public listings are included.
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

  -- Acquire old/new locks in stable order to avoid deadlocks between profile updates.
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

alter function listing_photo_guard.listing_photo_storage_paths(text[], jsonb) owner to postgres;
alter function listing_photo_guard.guard_listing_photo_reference_changes() owner to postgres;
alter function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) owner to postgres;
alter function listing_photo_guard.guard_profile_avatar_reference_change() owner to postgres;

revoke all on function listing_photo_guard.listing_photo_storage_paths(text[], jsonb)
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.guard_listing_photo_reference_changes()
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  from public, anon, authenticated, service_role;
revoke all on function listing_photo_guard.guard_profile_avatar_reference_change()
  from public, anon, authenticated, service_role;
grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text)
  to authenticated;

drop trigger if exists guard_listing_photo_reference_changes on public.listings;
create trigger guard_listing_photo_reference_changes
  before insert or update of photo_urls, details
  on public.listings
  for each row execute function listing_photo_guard.guard_listing_photo_reference_changes();

drop trigger if exists profiles_guard_avatar_photo_reference_changes on public.profiles;
create trigger profiles_guard_avatar_photo_reference_changes
  before insert or update of avatar_url
  on public.profiles
  for each row execute function listing_photo_guard.guard_profile_avatar_reference_change();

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

