# Seller promotions

Sellers can request a free featured placement for an active listing from Seller Center. Requests are pending until an administrator approves or rejects them. Approval gives the listing a featured status for seven days; no payment provider, paid subscription, or external messaging service is used.

The `listing_promotions` table is protected by RLS. Sellers can submit requests only for their own active listings and read only their own requests. Administrators with a row in `admin_users` can review requests. Public reads are restricted to active, unexpired promotions. A partial unique index prevents duplicate pending/active promotions for one listing.

Apply `supabase/migrations/20261210030000_listing_promotions.sql` before enabling this feature in a deployed environment. This migration is included in the draft PR only and has not been applied to staging or production.
