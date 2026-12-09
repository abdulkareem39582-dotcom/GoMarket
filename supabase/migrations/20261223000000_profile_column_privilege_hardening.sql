-- Limit profile API access to approved public/editable fields and restore
-- the trusted Auth -> profile lifecycle hooks found missing in staging.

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

-- Browser clients must not create arbitrary profiles or set trust flags.
drop policy if exists "Users can insert their own profile" on public.profiles;

-- Staging had the trusted profile-creation function but no auth.users trigger.
-- Restore it so new email/password and OAuth accounts receive a profile row.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the public email-verification badge synchronized with Supabase Auth.
create or replace function public.sync_profile_email_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.profiles
  set email_verified = (new.email_confirmed_at is not null)
  where id = new.id;
  return new;
end;
$function$;

revoke all on function public.sync_profile_email_verification()
  from public, anon, authenticated, service_role;

drop trigger if exists sync_profile_email_verification on auth.users;
create trigger sync_profile_email_verification
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is distinct from new.email_confirmed_at)
  execute function public.sync_profile_email_verification();

-- The existing phone-sync function was also present without an Auth trigger.
drop trigger if exists sync_profile_phone_verification on auth.users;
create trigger sync_profile_phone_verification
  after update of phone, phone_confirmed_at on auth.users
  for each row
  when (old.phone is distinct from new.phone
     or old.phone_confirmed_at is distinct from new.phone_confirmed_at)
  execute function public.sync_profile_phone_verification();

-- Existing accounts already have profile rows; reconcile public verification
-- flags with the authoritative Auth confirmation state.
update public.profiles p
set email_verified = (u.email_confirmed_at is not null),
    phone_verified = (u.phone_confirmed_at is not null)
from auth.users u
where u.id = p.id
  and (
    p.email_verified is distinct from (u.email_confirmed_at is not null)
    or p.phone_verified is distinct from (u.phone_confirmed_at is not null)
  );

commit;
