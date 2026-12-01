-- Extend the admin audit log to record customer-support actions.
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check check (action = any (array[
  'report_resolved',
  'report_dismissed',
  'warning_recorded',
  'block_reviewed',
  'listing_report_resolved',
  'listing_report_dismissed',
  'support_ticket_replied',
  'support_ticket_resolved',
  'support_ticket_reopened'
]::text[]));