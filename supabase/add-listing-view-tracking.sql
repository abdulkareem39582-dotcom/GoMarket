create table if not exists public.listing_views (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  visitor_key uuid not null,
  created_at timestamptz not null default now(),
  constraint listing_views_one_per_visitor unique (listing_id, visitor_key)
);

create index if not exists listing_views_listing_id_idx
  on public.listing_views (listing_id);

alter table public.listing_views enable row level security;

drop policy if exists "Visitors can record active listing views" on public.listing_views;
create policy "Visitors can record active listing views"
  on public.listing_views for insert to anon, authenticated
  with check (
    exists (
      select 1 from public.listings l
      where l.id = listing_id
        and l.status = 'active'
        and ((select auth.uid()) is null or l.user_id <> (select auth.uid()))
    )
  );

drop policy if exists "Sellers can view counts for their own listings" on public.listing_views;
create policy "Sellers can view counts for their own listings"
  on public.listing_views for select to authenticated
  using (
    exists (
      select 1 from public.listings l
      where l.id = listing_id and l.user_id = (select auth.uid())
    )
  );

grant insert on public.listing_views to anon, authenticated;
grant select on public.listing_views to authenticated;
