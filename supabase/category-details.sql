-- GoMarket category-specific listing metadata
-- Run once in Supabase Dashboard -> SQL Editor -> New query.
alter table public.listings
  add column if not exists details jsonb not null default '{}'::jsonb;

-- Keep category metadata as structured JSON so Jobs and Real Estate can evolve
-- without adding a new database column for every optional field.
