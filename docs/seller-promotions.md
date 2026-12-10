# Seller promotions

Sellers can request a free featured placement for an active listing from Seller Center. Requests are pending until an administrator approves or rejects them. Approval gives the listing a featured status for seven days; no payment provider, paid subscription, or external messaging service is used.

The `listing_promotions` table is protected by RLS. Sellers can submit requests only for their own active listings and read only their own requests. Administrators with a row in `admin_users` can review requests. Public reads are restricted to active, unexpired promotions. A partial unique index prevents duplicate pending/active promotions for one listing.

Apply `supabase/migrations/20261210030000_listing_promotions.sql` before enabling this feature in a deployed environment. This migration is included in the draft PR only and has not been applied to staging or production.


Expired featured rows stop appearing publicly at their exact `expires_at` time. Before a seller submits a new request, and before a paid activation, stale active rows for that listing are marked `expired`, freeing the one-open-promotion constraint without a scheduled job. The seller interface also stops treating an elapsed promotion as currently active. No scheduled database job is required for public badge expiry.


### Seller notifications

After applying `supabase/migrations/20261210030000_listing_promotions.sql`, apply `supabase/listing-promotion-notifications.sql`. The database trigger creates a deduplicated `user_notifications` row when a promotion is approved, rejected, expired, or cancelled. The existing GoMarket notification inbox and desktop-alert subscription deliver it to the seller. Notification titles and messages are translated in English, Georgian, and Russian. This migration does not send a separate email or SMS, and it does not schedule an advance expiry reminder; expiry notifications are generated when the promotion status is actually changed to `expired`.


### Automatic expiry and advance reminders

After applying the listing promotions migration and `supabase/listing-promotion-notifications.sql`, apply `supabase/listing-promotion-expiry-reminders.sql`. It creates a private database routine and schedules it hourly with Supabase Cron (UTC). The routine marks elapsed active promotions as expired, which triggers the existing end-of-promotion notification, and creates one advance reminder during the final 24 hours. A unique deduplication key prevents duplicate reminders. The job uses the project's existing `pg_cron` extension; it does not require `pg_net`, an Edge Function, an external scheduler, or a paid service. Monitor executions in Supabase Dashboard → Integrations → Cron. This setup file has not been applied to production.
