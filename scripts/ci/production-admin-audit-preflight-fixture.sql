-- Disposable CI fixture only: reproduce the existence of legacy column-level
-- audit write grants observed in the read-only production catalog audit.
-- Never run this fixture against staging or production.
grant insert (action) on table public.admin_audit_logs to authenticated;
grant update (notes) on table public.admin_audit_logs to authenticated;
