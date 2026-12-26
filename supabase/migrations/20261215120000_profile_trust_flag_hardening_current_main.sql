-- Keep public seller-profile fields editable while making verification flags
-- authoritative from Supabase Auth or administrator review.

begin;

alter table public.profiles enable row level security;

revoke all privileges on table public.profiles
  from public, anon, authenticated;

-- Table-level REVOKE does not remove column-level grants. Clear those too
-- before restoring only the public profile read fields and editable fields.
do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'profiles'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke all (%I) on table public.profiles from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke all (%I) on table public.profiles from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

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

-- Profile rows are created by the trusted Auth trigger, not browser clients.
drop policy if exists "Users can insert their own profile" on public.profiles;

-- Ensure the trusted profile creation trigger remains installed.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Synchronize email verification when Supabase Auth confirms or unconfirms an email.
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

-- Keep phone verification synchronized with the authoritative Auth field.
revoke all on function public.sync_profile_phone_verification()
  from public, anon, authenticated, service_role;

drop trigger if exists sync_profile_phone_verification on auth.users;
create trigger sync_profile_phone_verification
  after update of phone, phone_confirmed_at on auth.users
  for each row
  when (old.phone is distinct from new.phone
     or old.phone_confirmed_at is distinct from new.phone_confirmed_at)
  execute function public.sync_profile_phone_verification();

-- Reconcile existing public verification flags with Supabase Auth state.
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
