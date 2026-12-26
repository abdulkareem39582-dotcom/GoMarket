-- Keep the append-only admin audit action constraint in sync with every
-- action emitted by the atomic moderation RPCs.
--
-- Without these values, SECURITY DEFINER RPCs update their target row and then
-- fail when the audit INSERT violates admin_audit_logs_action_check. The
-- transaction rolls back, so the moderation decision is not committed.

begin;

alter table public.admin_audit_logs
  drop constraint if exists admin_audit_logs_action_check;

alter table public.admin_audit_logs
  add constraint admin_audit_logs_action_check
  check (action = any (array[
    'report_resolved',
    'report_dismissed',
    'report_marked_reviewing',
    'report_evidence_viewed',
    'warning_recorded',
    'block_reviewed',
    'listing_report_resolved',
    'listing_report_dismissed',
    'listing_report_marked_reviewing',
    'support_ticket_replied',
    'support_ticket_resolved',
    'support_ticket_reopened',
    'listing_hidden',
    'listing_restored',
    'account_suspended',
    'account_banned',
    'account_restored',
    'moderation_lock_reconciled',
    'listing_risk_reviewed',
    'listing_risk_dismissed',
    'seller_identity_verified',
    'seller_identity_verification_rejected',
    'seller_verification_document_deleted',
    'service_payment_review_note'
  ]::text[]));

commit;
