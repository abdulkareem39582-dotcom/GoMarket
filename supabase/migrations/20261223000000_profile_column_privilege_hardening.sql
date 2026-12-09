-- Limit profile API access to the public profile fields and editable fields.
-- Trust flags and account identity remain controlled by trusted triggers/RPCs.

begin;

alter table public.profiles enable row level security;

revoke all privileges on table public.profiles
  from public, anon, authenticated;

grant select (
  id,
  display_name,
  avatar_url,
  created_at,
  bio,
  location,
  phone_verified,
  email_verified,
  identity_verified
) on table public.profiles to anon, authenticated;

grant update (
  display_name,
  avatar_url,
  bio,
  location
) on table public.profiles to authenticated;

-- Do not permit browser clients to create arbitrary profile rows or mutate
-- trust indicators. Auth signup's trusted trigger remains responsible for
-- initial profile creation; verification triggers/RPCs own trust flags.
drop policy if exists "Users can insert their own profile" on public.profiles;

commit;
