-- Free seller promotion requests with administrator approval.
begin;

create table if not exists public.listing_promotions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  promotion_type text not null default 'featured' check (promotion_type in ('featured')),
  status text not null default 'pending' check (status in ('pending','active','rejected','expired','cancelled')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  starts_at timestamptz,
  expires_at timestamptz,
  admin_note text,
  constraint listing_promotions_review_dates check (
    (status <> 'active') or (starts_at is not null and expires_at is not null and expires_at > starts_at)
  )
);

create index if not exists listing_promotions_listing_status_idx
  on public.listing_promotions (listing_id, status, expires_at desc);
create index if not exists listing_promotions_status_requested_idx
  on public.listing_promotions (status, requested_at desc);

create unique index if not exists listing_promotions_one_open_per_listing
  on public.listing_promotions (listing_id)
  where status in ('pending','active');

alter table public.listing_promotions enable row level security;
revoke all privileges on table public.listing_promotions from public, anon, authenticated;
grant select, insert on public.listing_promotions to authenticated;
grant update (status, reviewed_at, reviewed_by, starts_at, expires_at, admin_note) on public.listing_promotions to authenticated;

drop policy if exists "Sellers read own listing promotions" on public.listing_promotions;
create policy "Sellers read own listing promotions"
  on public.listing_promotions for select to authenticated
  using (seller_id = (select auth.uid()));

drop policy if exists "Admins read listing promotions" on public.listing_promotions;
create policy "Admins read listing promotions"
  on public.listing_promotions for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())));

drop policy if exists "Owners request promotion for active listings" on public.listing_promotions;
create policy "Owners request promotion for active listings"
  on public.listing_promotions for insert to authenticated
  with check (
    seller_id = (select auth.uid())
    and status = 'pending'
    and promotion_type = 'featured'
    and reviewed_at is null and reviewed_by is null
    and starts_at is null and expires_at is null
    and exists (
      select 1 from public.listings l
      where l.id = listing_id and l.user_id = (select auth.uid()) and l.status = 'active'
    )
  );

drop policy if exists "Admins review listing promotions" on public.listing_promotions;
create policy "Admins review listing promotions"
  on public.listing_promotions for update to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
    and (
      (status = 'active' and reviewed_by = (select auth.uid())
        and reviewed_at is not null and starts_at is not null and expires_at > starts_at)
      or (status in ('rejected','expired','cancelled'))
    )
  );

-- Public clients may read only currently active promotion rows, not requests or notes.
-- Anonymous clients need only the fields used to display an active featured badge.
-- Do not expose admin_note, reviewed_by, or other review metadata publicly.
grant select (listing_id, promotion_type, status, starts_at, expires_at)
  on public.listing_promotions to anon;
drop policy if exists "Public read active listing promotions" on public.listing_promotions;
create policy "Public read active listing promotions"
  on public.listing_promotions for select to anon, authenticated
  using (status = 'active' and starts_at <= now() and expires_at > now());

commit;
