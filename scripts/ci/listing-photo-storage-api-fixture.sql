-- Minimal local-only schema needed to exercise the real Supabase Storage HTTP API.
-- This fixture is loaded only into the disposable Supabase stack in CI.
create table public.profiles (
  id uuid primary key,
  avatar_url text
);

create table public.listings (
  id uuid primary key,
  user_id uuid not null,
  title text not null,
  price numeric not null,
  city text not null,
  category text not null,
  condition text not null,
  status text not null,
  photo_urls text[] not null default array[]::text[],
  details jsonb not null default '{}'::jsonb
);

alter table public.listings enable row level security;

grant select on public.listings to authenticated;
grant update (photo_urls, details) on public.listings to authenticated;

create policy "CI listing owners can update photo references"
  on public.listings
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
