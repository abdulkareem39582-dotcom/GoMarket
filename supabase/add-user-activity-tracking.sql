-- GoMarket privacy-minimal active-user tracking.
-- Apply this script in Supabase SQL Editor before enabling the admin active-user metrics.
-- Stores only each signed-in user's latest activity timestamp; no IP, device, location,
-- or page-history data is collected.

create table if not exists public.user_activity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create index if not exists user_activity_last_seen_at_idx
  on public.user_activity (last_seen_at desc);

alter table public.user_activity enable row level security;

drop policy if exists "Users can view their own activity" on public.user_activity;
create policy "Users can view their own activity"
  on public.user_activity
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Admins can view all user activity" on public.user_activity;
create policy "Admins can view all user activity"
  on public.user_activity
  for select to authenticated
  using (
    exists (
      select 1
      from public.admin_users a
      where a.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can insert their own activity" on public.user_activity;
create policy "Users can insert their own activity"
  on public.user_activity
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own activity" on public.user_activity;
create policy "Users can update their own activity"
  on public.user_activity
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update on public.user_activity to authenticated;

comment on table public.user_activity is
  'Stores only each account latest activity timestamp for aggregate admin active-user counts.';
