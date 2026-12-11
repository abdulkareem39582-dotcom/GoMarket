-- GoMarket privacy-minimal active-user tracking.
-- Apply this script in Supabase SQL Editor before enabling the admin active-user metrics.
-- Stores only each signed-in user's latest activity timestamp; no IP, device, location,
-- or page-history data is collected. Clients cannot write timestamps directly.
create table if not exists public.user_activity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
create index if not exists user_activity_last_seen_at_idx on public.user_activity (last_seen_at desc);
alter table public.user_activity enable row level security;
drop policy if exists "Users can view their own activity" on public.user_activity;
create policy "Users can view their own activity" on public.user_activity for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Admins can view all user activity" on public.user_activity;
create policy "Admins can view all user activity" on public.user_activity for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));
drop policy if exists "Users can insert their own activity" on public.user_activity;
drop policy if exists "Users can update their own activity" on public.user_activity;
revoke all on public.user_activity from anon, authenticated;
grant select on public.user_activity to authenticated;
create or replace function public.record_user_activity()
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare current_user_id uuid := auth.uid();
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  insert into public.user_activity (user_id, last_seen_at) values (current_user_id, now())
  on conflict (user_id) do update set last_seen_at = now()
    where public.user_activity.last_seen_at <= now() - interval '5 minutes';
end;
$$;
alter function public.record_user_activity() owner to postgres;
revoke all on function public.record_user_activity() from public, anon;
grant execute on function public.record_user_activity() to authenticated;
comment on table public.user_activity is
  'Stores only each account latest activity timestamp for aggregate admin active-user counts.';
