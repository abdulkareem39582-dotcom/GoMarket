-- READ-ONLY production preflight for the listing-photo reference guard.
-- Run only against a verified production-derived isolated clone before rehearsing
-- supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql.
-- This file intentionally performs no DDL, DML, grants, policy changes, or Storage operations.

do $preflight$
declare
  v_delete_policy_count integer;
  v_legacy_policy_count integer;
  v_authenticated_oid oid;
begin
  if to_regclass('public.listings') is null
     or to_regclass('public.profiles') is null
     or to_regclass('storage.objects') is null
     or to_regclass('storage.buckets') is null then
    raise exception 'Required public/profiles/Storage relations are missing';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listings'
      and column_name = 'id' and udt_name = 'uuid'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listings'
      and column_name = 'user_id' and udt_name = 'uuid'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listings'
      and column_name = 'photo_urls' and data_type = 'ARRAY' and udt_name = '_text'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listings'
      and column_name = 'details' and udt_name = 'jsonb'
  ) then
    raise exception 'Production listings columns/types do not match the photo-guard migration assumptions';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'id' and udt_name = 'uuid'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'avatar_url' and udt_name = 'text'
  ) then
    raise exception 'Production profiles columns/types do not match the avatar-guard migration assumptions';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'objects'
      and column_name = 'bucket_id' and udt_name = 'text'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'objects'
      and column_name = 'name' and udt_name = 'text'
  ) then
    raise exception 'Storage object columns/types do not match the photo-guard migration assumptions';
  end if;

  if to_regprocedure('auth.uid()') is null
     or to_regprocedure('storage.foldername(text)') is null
     or to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is null then
    raise exception 'Required auth, Storage path, or advisory-lock helper is missing';
  end if;

  if not exists (select 1 from pg_roles where rolname = 'postgres')
     or not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception 'Expected postgres/authenticated database roles are missing';
  end if;

  if not exists (
    select 1 from storage.buckets
    where id = 'listing-photos' and public is true
  ) then
    raise exception 'Expected public listing-photos bucket is missing or not public';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'storage.objects'::regclass and relrowsecurity is true
  ) then
    raise exception 'Storage object RLS is not enabled';
  end if;

  if to_regnamespace('listing_photo_guard') is not null then
    raise exception 'listing_photo_guard schema already exists; inspect live objects before using this pre-migration preflight';
  end if;

  if exists (
    select 1 from pg_trigger
    where not tgisinternal
      and (
        (tgrelid = 'public.listings'::regclass and tgname = 'guard_listing_photo_reference_changes')
        or (tgrelid = 'public.profiles'::regclass and tgname = 'profiles_guard_avatar_photo_reference_changes')
      )
  ) then
    raise exception 'A target photo-reference trigger already exists; inspect live objects before migration rehearsal';
  end if;

  select oid into v_authenticated_oid from pg_roles where rolname = 'authenticated';

  select count(*) into v_delete_policy_count
  from pg_policy p
  where p.polrelid = 'storage.objects'::regclass
    and p.polcmd in ('d', '*')
    and exists (
      select 1
      from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  select count(*) into v_legacy_policy_count
  from pg_policy p
  where p.polrelid = 'storage.objects'::regclass
    and p.polname = 'Users delete photos in their own folder'
    and p.polcmd in ('d', '*')
    and exists (
      select 1
      from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  if v_delete_policy_count <> 1 or v_legacy_policy_count <> 1 then
    raise exception 'Unexpected authenticated Storage DELETE policy inventory (total %, expected legacy %, expected exactly 1/1); inspect every policy before proceeding',
      v_delete_policy_count, v_legacy_policy_count;
  end if;
end;
$preflight$;

-- Privacy-preserving inventory counts only; no user IDs, object names, URLs, or message data.
select
  (select count(*) from storage.objects where bucket_id = 'listing-photos') as listing_photo_object_count,
  (select count(*) from storage.objects
    where bucket_id = 'listing-photos'
      and coalesce(cardinality(storage.foldername(name)), 0) <> 1) as nested_or_nonstandard_object_path_count,
  (select count(*) from public.listings
    where coalesce(cardinality(photo_urls), 0) > 0) as listings_with_photo_urls_count,
  (select count(*) from public.listings
    where coalesce(details::text, '') like '%/storage/v1/object/public/listing-photos/%') as listings_with_legacy_detail_photo_url_count,
  (select count(*) from public.profiles
    where coalesce(avatar_url, '') like '%/storage/v1/object/public/listing-photos/%') as profiles_with_listing_photo_avatar_count;

-- Show every DELETE/ALL policy and its expression for manual review.
select
  p.polname as policy_name,
  p.polcmd as command,
  array(
    select case when role_oid = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(role_oid) end
    from unnest(p.polroles) as policy_role(role_oid)
    order by 1
  ) as applies_to,
  pg_catalog.pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) as check_expression
from pg_policy p
where p.polrelid = 'storage.objects'::regclass
  and p.polcmd in ('d', '*')
order by p.polname;
