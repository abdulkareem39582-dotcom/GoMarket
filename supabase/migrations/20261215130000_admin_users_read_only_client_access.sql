-- Admin allowlist membership is read-only to browser clients.
-- Membership changes must be performed by trusted administrative operations.

begin;

revoke all privileges on table public.admin_users from public, anon, authenticated;
grant select on table public.admin_users to authenticated;

commit;
