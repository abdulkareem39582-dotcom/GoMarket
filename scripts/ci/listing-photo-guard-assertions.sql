-- Verify the shared listing-photo guard's schema, trigger and delete policy contract.
do $$
begin
  -- Exercise real decoder/path-helper behavior (not only catalog presence).
  if listing_photo_guard.decode_url_path('owner/a%20b.jpg') <> 'owner/a b.jpg'
     or listing_photo_guard.decode_url_path('owner/%E2%82%AC.jpg') <> 'owner/€.jpg'
     or listing_photo_guard.decode_url_path('owner/a+b.jpg') <> 'owner/a+b.jpg'
     or listing_photo_guard.decode_url_path('owner/a%2G.jpg') <> 'owner/a%2G.jpg' then
    raise exception 'Listing-photo URL path decoding contract failed';
  end if;

  if listing_photo_guard.listing_photo_storage_paths(
       array['https://example.invalid/storage/v1/object/public/listing-photos/owner/a%2Bb.jpg'],
       '{"preview":"https://example.invalid/storage/v1/object/public/listing-photos/owner/b%20c.jpg"}'::jsonb
     ) is distinct from array['owner/a+b.jpg', 'owner/b c.jpg']::text[] then
    raise exception 'Listing-photo URL extraction did not decode and sort all paths';
  end if;

  begin
    perform listing_photo_guard.decode_url_path('owner/%FF.jpg');
    raise exception 'Invalid UTF-8 path encoding unexpectedly decoded';
  exception
    when character_not_in_repertoire then
      null;
  end;

  if not exists (
    select 1 from pg_namespace
    where nspname = 'listing_photo_guard'
  ) then
    raise exception 'Listing-photo guard schema missing';
  end if;

  if not has_schema_privilege('authenticated', 'listing_photo_guard', 'USAGE')
     or has_schema_privilege('anon', 'listing_photo_guard', 'USAGE')
     or has_schema_privilege('service_role', 'listing_photo_guard', 'USAGE') then
    raise exception 'Listing-photo guard schema exposure is incorrect';
  end if;

  if not has_function_privilege(
       'authenticated',
       'listing_photo_guard.can_delete_unreferenced_listing_photo(text,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'anon',
       'listing_photo_guard.can_delete_unreferenced_listing_photo(text,text)',
       'EXECUTE'
     )
     or has_function_privilege(
       'service_role',
       'listing_photo_guard.can_delete_unreferenced_listing_photo(text,text)',
       'EXECUTE'
     ) then
    raise exception 'Listing-photo delete predicate execute grants are incorrect';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.listings'::regclass
      and tgname = 'guard_listing_photo_reference_changes'
      and tgenabled = 'O'
      and not tgisinternal
  ) then
    raise exception 'Listing photo reference trigger missing or disabled';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.profiles'::regclass
      and tgname = 'profiles_guard_avatar_photo_reference_changes'
      and tgenabled = 'O'
      and not tgisinternal
  ) then
    raise exception 'Profile avatar reference trigger missing or disabled';
  end if;

  if not exists (
    select 1 from pg_policy
    where polrelid = 'storage.objects'::regclass
      and polname = 'Users delete unreferenced listing photos in their own folder'
  ) then
    raise exception 'Unreferenced listing-photo delete policy missing';
  end if;

  if exists (
    select 1 from pg_policy
    where polrelid = 'storage.objects'::regclass
      and polname = 'Users delete photos in their own folder'
  ) then
    raise exception 'Legacy unrestricted listing-photo delete policy remains';
  end if;

  if has_function_privilege(
       'authenticated',
       'listing_photo_guard.guard_listing_photo_reference_changes()',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'listing_photo_guard.guard_profile_avatar_reference_change()',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'listing_photo_guard.listing_photo_storage_paths(text[],jsonb)',
       'EXECUTE'
     ) then
    raise exception 'Internal listing-photo guard helper is directly executable';
  end if;
end;
$$;
