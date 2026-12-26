-- Notifications are private to authenticated users. Keep the existing
-- authenticated owner/admin RLS policies and remove all anonymous table
-- and column grants from the staging schema.
revoke all privileges on table public.user_notifications from anon;
revoke all privileges (body, created_at, dedupe_key, id, listing_id, read_at, title, type, user_id)
  on table public.user_notifications from anon;
