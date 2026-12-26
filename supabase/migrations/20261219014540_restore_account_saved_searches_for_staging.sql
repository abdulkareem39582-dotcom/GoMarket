-- Account-synced saved searches and automatic matching-listing alerts.
begin;

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  filters jsonb not null check (jsonb_typeof(filters) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_searches_unique_user_filters unique (user_id, filters)
);

create index if not exists saved_searches_user_created_idx
  on public.saved_searches (user_id, created_at desc);

alter table public.saved_searches enable row level security;
revoke all privileges on table public.saved_searches from public, anon, authenticated;
grant select, insert, update, delete on table public.saved_searches to authenticated;

drop policy if exists "Users read their own saved searches" on public.saved_searches;
create policy "Users read their own saved searches"
  on public.saved_searches for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create their own saved searches" on public.saved_searches;
create policy "Users create their own saved searches"
  on public.saved_searches for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their own saved searches" on public.saved_searches;
create policy "Users update their own saved searches"
  on public.saved_searches for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own saved searches" on public.saved_searches;
create policy "Users delete their own saved searches"
  on public.saved_searches for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Enforce the same ten-search limit on the server, not only in the UI.
create or replace function private.enforce_saved_search_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  saved_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));

  if exists (
    select 1 from public.saved_searches existing
    where existing.user_id = new.user_id and existing.filters = new.filters
  ) then
    return new;
  end if;

  select count(*)::integer into saved_count
  from public.saved_searches existing
  where existing.user_id = new.user_id;

  if saved_count >= 10 then
    delete from public.saved_searches oldest
    where oldest.id = (
      select existing.id
      from public.saved_searches existing
      where existing.user_id = new.user_id
      order by existing.created_at asc, existing.id asc
      limit 1
    );
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_saved_search_limit() from public, anon, authenticated, service_role;
drop trigger if exists enforce_saved_search_limit_before_insert on public.saved_searches;
create trigger enforce_saved_search_limit_before_insert
  before insert on public.saved_searches
  for each row execute function private.enforce_saved_search_limit();

-- Notify the owner of a saved search when a new active listing matches it.
create or replace function private.notify_saved_search_matches_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  saved record;
  search_term text;
  min_price text;
  max_price text;
begin
  if new.status <> 'active'
     or (new.expires_at is not null and new.expires_at <= now()) then
    return new;
  end if;

  for saved in
    select id, user_id, name, filters
    from public.saved_searches
    where user_id <> new.user_id
  loop
    search_term := pg_catalog.btrim(coalesce(saved.filters->>'search', ''));
    min_price := coalesce(saved.filters->>'minPrice', '');
    max_price := coalesce(saved.filters->>'maxPrice', '');

    if coalesce(saved.filters->>'selectedCategory', 'All') not in ('', 'All')
       and saved.filters->>'selectedCategory' <> new.category then
      continue;
    end if;

    if coalesce(saved.filters->>'filterCity', 'All') not in ('', 'All')
       and saved.filters->>'filterCity' <> new.city then
      continue;
    end if;

    if coalesce(saved.filters->>'filterCondition', 'All') not in ('', 'All')
       and saved.filters->>'filterCondition' <> new.condition then
      continue;
    end if;

    if coalesce(saved.filters->>'filterCurrency', 'All') not in ('', 'All')
       and saved.filters->>'filterCurrency' <> new.currency then
      continue;
    end if;

    if min_price ~ '^[0-9]+([.][0-9]+)?$' and new.price < min_price::numeric then
      continue;
    end if;

    if max_price ~ '^[0-9]+([.][0-9]+)?$' and new.price > max_price::numeric then
      continue;
    end if;

    if search_term <> ''
       and pg_catalog.strpos(
         pg_catalog.lower(pg_catalog.concat_ws(' ', new.title, new.description, new.details::text)),
         pg_catalog.lower(search_term)
       ) = 0 then
      continue;
    end if;

    if exists (
      select 1
      from pg_catalog.jsonb_each_text(coalesce(saved.filters->'detailFilters', '{}'::jsonb)) as detail_filter(key, value)
      where detail_filter.value not in ('', 'All')
        and pg_catalog.lower(coalesce(new.details->>detail_filter.key, '')) <> pg_catalog.lower(detail_filter.value)
    ) then
      continue;
    end if;

    insert into public.user_notifications
      (user_id, type, title, body, listing_id, dedupe_key)
    values (
      saved.user_id,
      'saved_search_match',
      'New listing matches your saved search',
      saved.name || ' · ' || new.title || ' · ' || new.city || ' · ' || new.price::text || ' ' || new.currency,
      new.id,
      'saved-search:' || saved.id::text || ':' || new.id::text
    )
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  end loop;

  return new;
end;
$function$;

revoke all on function private.notify_saved_search_matches_listing() from public, anon, authenticated, service_role;
drop trigger if exists notify_saved_search_matches_listing on public.listings;
create trigger notify_saved_search_matches_listing
  after insert or update of status on public.listings
  for each row execute function private.notify_saved_search_matches_listing();

commit;
