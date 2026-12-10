-- GoMarket verified transaction ledger foundation.
-- Apply only after review. This creates storage for payment-provider/server-verified
-- transactions; it does not initiate payments or create fake sales from listing prices.

create table if not exists public.marketplace_transactions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings(id) on delete set null,
  buyer_id uuid not null references auth.users(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'refunded', 'disputed', 'cancelled')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  commission_rate_bps integer not null default 0
    check (commission_rate_bps between 0 and 10000),
  commission_amount numeric(14,2) not null default 0
    check (commission_amount >= 0),
  seller_net_amount numeric(14,2) not null
    check (seller_net_amount >= 0),
  payment_provider text,
  provider_transaction_id text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketplace_transactions_distinct_parties check (buyer_id <> seller_id),
  constraint marketplace_transactions_amounts_reconcile
    check (round(gross_amount, 2) = round(commission_amount + seller_net_amount, 2)),
  constraint marketplace_transactions_provider_reference_unique
    unique (payment_provider, provider_transaction_id)
);

create index if not exists marketplace_transactions_status_completed_idx
  on public.marketplace_transactions (status, completed_at desc);
create index if not exists marketplace_transactions_seller_idx
  on public.marketplace_transactions (seller_id, created_at desc);
create index if not exists marketplace_transactions_buyer_idx
  on public.marketplace_transactions (buyer_id, created_at desc);

alter table public.marketplace_transactions enable row level security;

drop policy if exists "Admins can view marketplace transactions" on public.marketplace_transactions;
create policy "Admins can view marketplace transactions"
  on public.marketplace_transactions
  for select to authenticated
  using (
    exists (
      select 1
      from public.admin_users a
      where a.user_id = (select auth.uid())
    )
  );

-- Deliberately no INSERT, UPDATE, or DELETE policy/grant for browser users.
-- A future Edge Function must verify the payment provider webhook signature,
-- calculate commission server-side, and write using its server-only credentials.
revoke all on public.marketplace_transactions from anon, authenticated;
grant select on public.marketplace_transactions to authenticated;

comment on table public.marketplace_transactions is
  'Server-verified transaction ledger. Browser clients are read-only; financial records are created by trusted server-side payment verification.';
