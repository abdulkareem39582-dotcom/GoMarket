-- Verify the shared listing-photo guard's schema, trigger and delete policy contract.
do $block$
declare
  v_delete_function text;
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

  -- Exercise the delete predicate against disposable rows in this PostgreSQL container.
  -- These fixtures never touch a Supabase project or real Storage service.
  <<photo_fixture>>
  declare
    v_user_id uuid := 'f0f0f0f0-1111-4111-8111-111111111111';
    v_listing_id uuid := 'f1f1f1f1-2222-4222-8222-222222222222';
    v_photo_path text := 'f0f0f0f0-1111-4111-8111-111111111111/shared photo.jpg';
    v_photo_url text := 'https://example.invalid/storage/v1/object/public/listing-photos/f0f0f0f0-1111-4111-8111-111111111111/shared%20photo.jpg';
  begin
    insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at)
    values (v_user_id, 'photo-guard-smoke@example.invalid', '{}'::jsonb, pg_catalog.now());

    insert into storage.objects(bucket_id, name)
    values ('listing-photos', v_photo_path);

    insert into public.listings(id, user_id, title, price, city, category, condition, photo_urls)
    values (v_listing_id, v_user_id, 'Photo guard smoke fixture', 1, 'Batumi', 'Electronics', 'Used', array[]::text[]);

    perform pg_catalog.set_config('request.jwt.claim.sub', v_user_id::text, true);

    update public.listings
      set photo_urls = array[v_photo_url]
      where id = v_listing_id;

    if listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos', v_photo_path) then
      raise exception 'A photo referenced by a listing was considered deletable';
    end if;

    update public.profiles set avatar_url = v_photo_url where id = v_user_id;
    update public.listings set photo_urls = array[]::text[] where id = v_listing_id;

    if listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos', v_photo_path) then
      raise exception 'A photo referenced by a profile avatar was considered deletable';
    end if;

    update public.profiles set avatar_url = null where id = v_user_id;

    if not listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos', v_photo_path) then
      raise exception 'An unreferenced owner photo was not eligible for deletion';
    end if;

    if listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos', 'another-user/photo.jpg')
       or listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos', v_user_id::text || '/nested/photo.jpg') then
      raise exception 'The delete predicate accepted a foreign or nested owner path';
    end if;

    delete from public.listings where id = v_listing_id;
    delete from auth.users where id = v_user_id;
    delete from storage.objects where bucket_id = 'listing-photos' and name = v_photo_path;
  end photo_fixture;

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

  select pg_catalog.pg_get_functiondef(
    'listing_photo_guard.can_delete_unreferenced_listing_photo(text,text)'::regprocedure
  ) into v_delete_function;

  if pg_catalog.strpos(v_delete_function, 'pg_try_advisory_xact_lock') = 0
     or pg_catalog.strpos(v_delete_function, 'pg_advisory_xact_lock') > 0 then
    raise exception 'Listing-photo delete predicate must use a nonblocking advisory lock';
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
$block$;
