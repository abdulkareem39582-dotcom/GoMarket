-- The recovery audit RPC records this action after Auth has been reconciled.
-- Keep it in the existing append-only admin audit stream's allowed action set.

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
    'moderation_lock_reconciled'
  ]::text[]));

commit;
