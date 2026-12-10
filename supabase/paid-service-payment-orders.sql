-- GoMarket paid first-party service orders (TBC Checkout).
-- Apply only after review. This is separate from buyer/seller item transactions.
-- It does not activate a promotion; the application must do that only after
-- a server-verified successful payment and the chosen promotion price/duration are approved.

create table if not exists public.service_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  listing_id uuid not null references public.listings(id) on delete restrict,
  service_code text not null check (service_code in ('featured_7_days')),
  status text not null default 'pending'
    check (status in ('pending', 'succeeded', 'failed', 'expired', 'cancelled', 'refunded', 'partially_refunded')),
  currency text not null default 'GEL' check (currency = 'GEL'),
  amount numeric(12,2) not null check (amount > 0),
  payment_provider text not null default 'tbc',
  merchant_payment_id uuid not null unique default gen_random_uuid(),
  provider_payment_id text unique,
  provider_transaction_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists service_payment_orders_user_created_idx
  on public.service_payment_orders (user_id, created_at desc);
create index if not exists service_payment_orders_listing_created_idx
  on public.service_payment_orders (listing_id, created_at desc);
create index if not exists service_payment_orders_created_idx
  on public.service_payment_orders (created_at desc);

-- A listing can have only one unresolved checkout at a time. This protects
-- against duplicate sessions even when two create-payment requests race.
create unique index if not exists service_payment_orders_one_pending_per_listing_idx
  on public.service_payment_orders (user_id, listing_id, service_code)
  where status = 'pending';

alter table public.service_payment_orders enable row level security;

drop policy if exists "Users can view their own service payment orders" on public.service_payment_orders;
create policy "Users can view their own service payment orders"
  on public.service_payment_orders
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Admins can view all service payment orders" on public.service_payment_orders;
create policy "Admins can view all service payment orders"
  on public.service_payment_orders
  for select to authenticated
  using (
    exists (
      select 1 from public.admin_users a
      where a.user_id = (select auth.uid())
    )
  );

revoke all on public.service_payment_orders from anon, authenticated;
grant select on public.service_payment_orders to authenticated;

comment on table public.service_payment_orders is
  'Payments for GoMarket-owned paid services only. TBC payment status is verified server-side before an order is marked succeeded. Browser users cannot create or modify orders.';
