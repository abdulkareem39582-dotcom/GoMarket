-- Close legacy direct-admin UPDATE paths after the dashboard moved to audited RPCs.
-- Sellers retain column-scoped edits under the existing owner-only RLS policy.

begin;

-- Admin listing visibility changes must use admin_moderate_listing(), which
-- validates the transition and writes its audit event in the same transaction.
drop policy if exists "Admins can moderate listings" on public.listings;
revoke update on table public.listings from public, anon, authenticated;

-- Keep seller editing functional, but limit the browser to fields used by the
-- listing editor, pause/resume controls, and renewal flow. RLS still requires
-- user_id = auth.uid(); moderation metadata and ownership cannot be changed.
grant update (
  title,
  price,
  city,
  category,
  condition,
  description,
  photo_urls,
  status,
  details,
  expires_at,
  currency
) on table public.listings to authenticated;

-- Admin support-ticket replies/status changes must use
-- admin_update_support_ticket(), which atomically writes the audit event.
drop policy if exists "Admins respond to support tickets" on public.support_tickets;
revoke update on table public.support_tickets from public, anon, authenticated;

-- Existing column-level grants survive a table-level REVOKE, so remove the
-- legacy ticket-field grants explicitly as well.
revoke update (status, admin_reply, updated_at)
  on table public.support_tickets
  from public, anon, authenticated;

commit;
