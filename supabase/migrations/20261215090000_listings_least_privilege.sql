-- Restrict listing table privileges to the operations used by the marketplace.
-- Row-level security continues to decide which authenticated rows can be changed.
begin;

-- Anonymous visitors may browse public listings, but cannot mutate them.
revoke insert, update, delete, truncate, references, trigger, maintain
  on table public.listings
  from public, anon;

-- Signed-in sellers retain INSERT/UPDATE/DELETE, which are constrained by
-- the existing owner-scoped RLS policies. They do not need table maintenance
-- or trigger-management privileges.
revoke truncate, references, trigger, maintain
  on table public.listings
  from authenticated;

commit;
