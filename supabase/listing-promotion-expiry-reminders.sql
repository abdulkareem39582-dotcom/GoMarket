-- Hourly processing for free featured promotion expiry and advance reminders.
-- Apply after the listing_promotions migration and listing-promotion-notifications.sql.
-- Supabase pg_cron is already enabled in the GoMarket project.

create or replace function private.process_listing_promotion_expiry()
returns jsonb
language plpgsql
set search_path = pg_catalog, public, private
as $$
declare
  expired_count integer := 0;
  reminder_count integer := 0;
begin
  -- Mark expired featured periods first. The status-change trigger creates
  -- the seller's "promotion ended" notification exactly once.
  update public.listing_promotions
  set status = 'expired'
  where status = 'active'
    and expires_at is not null
    and expires_at <= now();

  get diagnostics expired_count = row_count;

  -- Send one advance reminder during the final 24 hours. The unique dedupe
  -- key makes retries and repeated hourly runs safe.
  insert into public.user_notifications
    (user_id, type, title, body, listing_id, dedupe_key)
  select
    p.seller_id,
    'listing_promotion_expiring',
    'Your featured promotion is ending soon',
    'Your featured promotion ends within 24 hours. You can request another promotion after it expires.',
    p.listing_id,
    'listing-promotion-expiring:' || p.id::text
  from public.listing_promotions p
  join public.listings l on l.id = p.listing_id
  where p.status = 'active'
    and p.expires_at > now()
    and p.expires_at <= now() + interval '24 hours'
    and l.status = 'active'
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  get diagnostics reminder_count = row_count;

  return jsonb_build_object(
    'expired_promotions', expired_count,
    'expiry_reminders_created', reminder_count
  );
end;
$$;

revoke all on function private.process_listing_promotion_expiry() from public, anon, authenticated;

-- A stable job name makes this setup re-runnable: cron.schedule replaces
-- the existing job with the same name instead of creating duplicates.
select cron.schedule(
  'gomarket-promotion-expiry-reminders',
  '0 * * * *',
  'select private.process_listing_promotion_expiry();'
);
