-- Seller following and new-listing notifications.
begin;

create table if not exists public.seller_follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint seller_follows_not_self check (follower_id <> seller_id),
  constraint seller_follows_unique_pair unique (follower_id, seller_id)
);

create index if not exists seller_follows_seller_created_idx
  on public.seller_follows (seller_id, created_at desc);

create index if not exists seller_follows_follower_created_idx
  on public.seller_follows (follower_id, created_at desc);

alter table public.seller_follows enable row level security;
revoke all privileges on table public.seller_follows from public, anon, authenticated;
grant select, delete on table public.seller_follows to authenticated;
grant insert (follower_id, seller_id) on table public.seller_follows to authenticated;

drop policy if exists "Users read their own follows" on public.seller_follows;
create policy "Users read their own follows"
  on public.seller_follows for select to authenticated
  using ((select auth.uid()) = follower_id);

drop policy if exists "Users follow sellers as themselves" on public.seller_follows;
create policy "Users follow sellers as themselves"
  on public.seller_follows for insert to authenticated
  with check ((select auth.uid()) = follower_id and follower_id <> seller_id);

drop policy if exists "Users unfollow sellers as themselves" on public.seller_follows;
create policy "Users unfollow sellers as themselves"
  on public.seller_follows for delete to authenticated
  using ((select auth.uid()) = follower_id);

-- Expose only an aggregate count, never the identities of followers.
create or replace function public.get_seller_follower_count(p_seller_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $function$
  select count(*)::bigint
  from public.seller_follows
  where seller_id = p_seller_id;
$function$;

revoke all on function public.get_seller_follower_count(uuid) from public;
grant execute on function public.get_seller_follower_count(uuid) to anon, authenticated;

-- Notify followers once when a seller publishes a new active listing.
create or replace function public.notify_followers_of_new_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status <> 'active'
     or (new.expires_at is not null and new.expires_at <= now()) then
    return new;
  end if;

  insert into public.user_notifications
    (user_id, type, title, body, listing_id, dedupe_key)
  select
    follows.follower_id,
    'followed_seller_listing',
    'New listing from a seller you follow',
    new.title || ' · ' || new.city || ' · ' || new.price::text || ' ' || new.currency,
    new.id,
    'seller-follow:' || follows.follower_id::text || ':' || new.id::text
  from public.seller_follows follows
  where follows.seller_id = new.user_id
    and follows.follower_id <> new.user_id
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  return new;
end;
$function$;

revoke all on function public.notify_followers_of_new_listing() from public, anon, authenticated, service_role;

drop trigger if exists notify_followers_after_listing_insert on public.listings;
create trigger notify_followers_after_listing_publish
  after insert or update of status on public.listings
  for each row execute function public.notify_followers_of_new_listing();

commit;
