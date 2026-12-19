-- Add covering indexes for foreign keys identified by Supabase's performance advisor.
-- IF NOT EXISTS keeps this migration safe across staging/production schema drift.
create index if not exists listing_promotions_reviewed_by_idx
  on public.listing_promotions (reviewed_by)
  where reviewed_by is not null;

create index if not exists listing_promotions_seller_id_idx
  on public.listing_promotions (seller_id);

create index if not exists message_reactions_user_id_idx
  on public.message_reactions (user_id);

create index if not exists messages_reply_to_id_idx
  on public.messages (reply_to_id);

create index if not exists seller_verification_requests_reviewed_by_idx
  on public.seller_verification_requests (reviewed_by)
  where reviewed_by is not null;

create index if not exists user_moderation_updated_by_idx
  on public.user_moderation (updated_by)
  where updated_by is not null;

create index if not exists user_notifications_listing_id_idx
  on public.user_notifications (listing_id);

-- The operation-lock table exists in the newer staging schema but not in the
-- current production schema. Add its index only where that table is present.
do $migration$
begin
  if to_regclass('public.user_moderation_operation_locks') is not null then
    execute 'create index if not exists user_moderation_operation_locks_reconciliation_admin_id_idx on public.user_moderation_operation_locks (reconciliation_admin_id) where reconciliation_admin_id is not null';
  end if;
end
$migration$;
