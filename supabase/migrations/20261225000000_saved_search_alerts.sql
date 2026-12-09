-- Saved searches and in-app alerts for newly posted matching listings.
begin;

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  filters jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_searches_user_filters_unique unique (user_id, filters)
);

create index if not exists saved_searches_user_created_idx
  on public.saved_searches (user_id, created_at desc);

alter table public.saved_searches enable row level security;
revoke all privileges on table public.saved_searches from public, anon, authenticated;
grant select, delete on table public.saved_searches to authenticated;
grant insert (user_id, name, filters) on table public.saved_searches to authenticated;
grant update (name, filters) on table public.saved_searches to authenticated;

drop policy if exists "Users read their saved searches" on public.saved_searches;
create policy "Users read their saved searches"
  on public.saved_searches for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create their saved searches" on public.saved_searches;
create policy "Users create their saved searches"
  on public.saved_searches for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update their saved searches" on public.saved_searches;
create policy "Users update their saved searches"
  on public.saved_searches for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete their saved searches" on public.saved_searches;
create policy "Users delete their saved searches"
  on public.saved_searches for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.notify_saved_search_matches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_saved_search record;
  v_filters jsonb;
  v_query text;
  v_min_price text;
  v_max_price text;
begin
  if new.status <> 'active'
     or (new.expires_at is not null and new.expires_at <= now()) then
    return new;
  end if;

  -- Do not alert a seller about their own listing.
  for v_saved_search in
    select ss.id, ss.user_id, ss.name, ss.filters
    from public.saved_searches ss
    where ss.user_id <> new.user_id
  loop
    v_filters := v_saved_search.filters;

    if coalesce(v_filters->>'category', 'All') not in ('', 'All')
       and lower(v_filters->>'category') <> lower(new.category) then
      continue;
    end if;

    if coalesce(v_filters->>'city', 'All') not in ('', 'All')
       and lower(split_part(v_filters->>'city', ',', 1)) <> lower(split_part(new.city, ',', 1)) then
      continue;
    end if;

    if coalesce(v_filters->>'condition', 'All') not in ('', 'All')
       and lower(v_filters->>'condition') <> lower(coalesce(new.condition, 'Used')) then
      continue;
    end if;

    if coalesce(v_filters->>'currency', 'All') not in ('', 'All')
       and upper(v_filters->>'currency') <> upper(coalesce(new.currency, 'GEL')) then
      continue;
    end if;

    v_min_price := coalesce(v_filters->>'minPrice', '');
    if v_min_price ~ '^[0-9]+(\.[0-9]+)?$' and new.price < v_min_price::numeric then
      continue;
    end if;

    v_max_price := coalesce(v_filters->>'maxPrice', '');
    if v_max_price ~ '^[0-9]+(\.[0-9]+)?$' and new.price > v_max_price::numeric then
      continue;
    end if;

    v_query := lower(trim(coalesce(v_filters->>'query', '')));
    if v_query <> '' and exists (
      select 1
      from unnest(regexp_split_to_array(v_query, '\\s+')) as search_word
      where search_word <> ''
        and position(search_word in lower(concat_ws(' ', new.title, new.description, new.city, new.category, new.details::text))) = 0
    ) then
      continue;
    end if;

    insert into public.user_notifications
      (user_id, type, title, body, listing_id, dedupe_key)
    values
      (
        v_saved_search.user_id,
        'saved_search_match',
        'New match: ' || v_saved_search.name,
        new.title || ' · ' || new.city || ' · ' || new.price::text || ' ' || coalesce(new.currency, 'GEL'),
        new.id,
        'saved-search:' || v_saved_search.id::text || ':' || new.id::text
      )
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  end loop;

  return new;
end;
$function$;

revoke all on function public.notify_saved_search_matches() from public, anon, authenticated, service_role;

drop trigger if exists notify_saved_search_matches_after_listing_write on public.listings;
create trigger notify_saved_search_matches_after_listing_write
  after insert or update of status on public.listings
  for each row execute function public.notify_saved_search_matches();

commit;
