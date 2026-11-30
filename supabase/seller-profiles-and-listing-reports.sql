-- Phase 1: seller trust and listing reports.
-- Applied to the GoMarket Supabase project as seller_profiles_and_listing_reports.

alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists location text not null default '',
  add column if not exists phone_verified boolean not null default false;

alter table public.profiles drop constraint if exists profiles_bio_length_check;
alter table public.profiles add constraint profiles_bio_length_check check (char_length(bio) <= 500);
alter table public.profiles drop constraint if exists profiles_location_length_check;
alter table public.profiles add constraint profiles_location_length_check check (char_length(location) <= 80);

create or replace function public.sync_profile_phone_verification()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set phone_verified = (new.phone_confirmed_at is not null) where id = new.id;
  return new;
end;
$$;

drop trigger if exists sync_profile_phone_verification on auth.users;
create trigger sync_profile_phone_verification
  after update of phone, phone_confirmed_at on auth.users
  for each row
  when (old.phone is distinct from new.phone or old.phone_confirmed_at is distinct from new.phone_confirmed_at)
  execute function public.sync_profile_phone_verification();

revoke execute on function public.sync_profile_phone_verification() from public, anon, authenticated;

-- Verified status is written only by the Auth trigger, never by profile-edit requests.
revoke update on table public.profiles from authenticated;
grant update (display_name, avatar_url, bio, location) on table public.profiles to authenticated;
grant select on table public.profiles to anon, authenticated;

create table if not exists public.listing_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('scam','counterfeit','prohibited_item','misleading','duplicate','wrong_category','other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now(),
  constraint listing_reports_one_open_per_reporter unique (listing_id, reporter_id, status)
);

create index if not exists listing_reports_created_idx on public.listing_reports (created_at desc);
create index if not exists listing_reports_listing_idx on public.listing_reports (listing_id);
create index if not exists listing_reports_reporter_idx on public.listing_reports (reporter_id);

alter table public.listing_reports enable row level security;

drop policy if exists "Users can submit listing reports" on public.listing_reports;
create policy "Users can submit listing reports" on public.listing_reports
  for insert to authenticated with check (
    reporter_id = (select auth.uid())
    and exists (
      select 1 from public.listings l
      where l.id = listing_id and l.status = 'active' and l.user_id <> (select auth.uid())
    )
  );

drop policy if exists "Reporters can view their listing reports" on public.listing_reports;
create policy "Reporters can view their listing reports" on public.listing_reports
  for select to authenticated using (reporter_id = (select auth.uid()));

drop policy if exists "Admins can view listing reports" on public.listing_reports;
create policy "Admins can view listing reports" on public.listing_reports
  for select to authenticated using (exists (
    select 1 from public.admin_users a where a.user_id = (select auth.uid())
  ));

drop policy if exists "Admins can update listing reports" on public.listing_reports;
create policy "Admins can update listing reports" on public.listing_reports
  for update to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));

grant select, insert, update on public.listing_reports to authenticated;

update public.profiles p
set phone_verified = (u.phone_confirmed_at is not null)
from auth.users u
where u.id = p.id
  and p.phone_verified is distinct from (u.phone_confirmed_at is not null);
