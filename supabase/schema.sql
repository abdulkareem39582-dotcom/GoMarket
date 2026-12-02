-- GoMarket backend foundation for Supabase
-- Run this file in Supabase Dashboard -> SQL Editor -> New query.

create extension if not exists pgcrypto;

-- Public seller profiles, linked to Supabase Auth users.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 500),
  location text not null default '' check (char_length(location) <= 80),
  phone_verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- Marketplace listings.
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 100),
  price numeric(12,2) not null check (price >= 0),
  city text not null,
  category text not null,
  condition text not null default 'Used' check (condition in ('New', 'Used')),
  description text not null default '',
  photo_urls text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'sold', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);
alter table public.listings add column if not exists expires_at timestamptz;

create index if not exists listings_created_at_idx on public.listings (created_at desc);
create index if not exists listings_category_city_idx on public.listings (category, city);
create index if not exists listings_user_id_idx on public.listings (user_id);

-- Reports about suspicious or prohibited listings.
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
create policy "Users can submit listing reports" on public.listing_reports
  for insert to authenticated with check (
    reporter_id = (select auth.uid())
    and exists (select 1 from public.listings l where l.id = listing_id and l.status = 'active' and l.user_id <> (select auth.uid()))
  );
create policy "Reporters can view their listing reports" on public.listing_reports
  for select to authenticated using (reporter_id = (select auth.uid()));
grant select, insert on public.listing_reports to authenticated;


-- Saved listings: each account can save or remove its own favourites.
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint favorites_one_per_user_listing unique (user_id, listing_id)
);
create index if not exists favorites_user_created_idx
  on public.favorites (user_id, created_at desc);
alter table public.favorites enable row level security;
drop policy if exists "Users can view their own favorites" on public.favorites;
create policy "Users can view their own favorites"
  on public.favorites for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Users can save their own favorites" on public.favorites;
create policy "Users can save their own favorites"
  on public.favorites for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users can remove their own favorites" on public.favorites;
create policy "Users can remove their own favorites"
  on public.favorites for delete to authenticated
  using ((select auth.uid()) = user_id);
grant select, insert, delete on public.favorites to authenticated;

-- One conversation per buyer per listing.
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_one_per_buyer_listing unique (listing_id, buyer_id),
  constraint conversations_buyer_not_seller check (buyer_id <> seller_id)
);

create index if not exists conversations_buyer_id_idx on public.conversations (buyer_id);
create index if not exists conversations_seller_id_idx on public.conversations (seller_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);

-- Create a profile automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Keep the public phone-verification badge synchronized with Supabase Auth.
create or replace function public.sync_profile_phone_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  update public.profiles
     set phone_verified = (new.phone_confirmed_at is not null)
   where id = new.id;
  return new;
end;
$;
drop trigger if exists sync_profile_phone_verification on auth.users;
create trigger sync_profile_phone_verification
  after update of phone, phone_confirmed_at on auth.users
  for each row
  when (old.phone is distinct from new.phone or old.phone_confirmed_at is distinct from new.phone_confirmed_at)
  execute function public.sync_profile_phone_verification();
revoke execute on function public.sync_profile_phone_verification() from public, anon, authenticated;


-- Keep updated_at current on listing edits.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists listings_set_updated_at on public.listings;
create trigger listings_set_updated_at
  before update on public.listings
  for each row execute procedure public.set_updated_at();

-- Trigger functions are not intended to be callable through the public Data API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- Enable row-level security.
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Profiles: visible to visitors; users may edit only their own profile.
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- Users may edit public profile fields, but never their own verification status.
revoke update on table public.profiles from authenticated;
grant update (display_name, avatar_url, bio, location) on public.profiles to authenticated;
grant select on public.profiles to anon, authenticated;


-- Listings: active, unexpired ads are public; owners and buyers in their
-- own conversations can still view relevant listings when they are no longer active.
drop policy if exists "Active listings and buyer conversation listings are visible" on public.listings;
drop policy if exists "Active listings are public" on public.listings;
drop policy if exists "Owners can view own listings" on public.listings;
drop policy if exists "Buyers can view listings in their conversations" on public.listings;

create policy "Active listings are public"
  on public.listings for select
  to anon, authenticated
  using (
    status = 'active'
    and (expires_at is null or expires_at > now())
  );

create policy "Owners can view own listings"
  on public.listings for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Buyers can view listings in their conversations"
  on public.listings for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.listing_id = listings.id
        and c.buyer_id = (select auth.uid())
    )
  );

grant select on public.listings to anon, authenticated;

drop policy if exists "Authenticated users can create listings" on public.listings;
create policy "Authenticated users can create listings"
  on public.listings for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Owners can update listings" on public.listings;
create policy "Owners can update listings"
  on public.listings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Owners can delete listings" on public.listings;
create policy "Owners can delete listings"
  on public.listings for delete to authenticated
  using (user_id = (select auth.uid()));

-- Conversations: only the buyer and seller can see them.
drop policy if exists "Participants can view conversations" on public.conversations;
create policy "Participants can view conversations"
  on public.conversations for select to authenticated
  using ((select auth.uid()) = buyer_id or (select auth.uid()) = seller_id);

drop policy if exists "Buyers can start conversations" on public.conversations;
create policy "Buyers can start conversations"
  on public.conversations for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and buyer_id <> seller_id
    and exists (
      select 1 from public.listings l
      where l.id = listing_id and l.user_id = seller_id and l.status = 'active'
    )
  );

-- Messages: only conversation participants can read or send.
drop policy if exists "Participants can view messages" on public.messages;
create policy "Participants can view messages"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
    )
  );

drop policy if exists "Participants can send messages as themselves" on public.messages;
create policy "Participants can send messages as themselves"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
    )
  );

-- Public image bucket. Uploads must be placed in a folder named with the owner's user ID.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Listing photos are publicly viewable" on storage.objects;
create policy "Listing photos are publicly viewable"
  on storage.objects for select
  using (bucket_id = 'listing-photos');

drop policy if exists "Users upload photos to their own folder" on storage.objects;
create policy "Users upload photos to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users update photos in their own folder" on storage.objects;
create policy "Users update photos in their own folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users delete photos in their own folder" on storage.objects;
create policy "Users delete photos in their own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Enable realtime delivery for new messages.
do $
begin
  alter publication supabase_realtime add table public.conversations;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$;

do $
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$;
