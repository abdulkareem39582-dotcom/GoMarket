-- Admin allowlist membership and moderation state are read-only to browser clients.
-- Membership and moderation changes must be performed by trusted administrative operations.

begin;

revoke all privileges on table public.admin_users from public, anon, authenticated;
grant select on table public.admin_users to authenticated;

-- user_moderation has an admin-only SELECT policy. All writes are performed by
-- trusted server-side moderation operations, never directly by browser clients.
revoke all privileges on table public.user_moderation from public, anon, authenticated;
grant select on table public.user_moderation to authenticated;

commit;
