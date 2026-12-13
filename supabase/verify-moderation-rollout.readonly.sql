-- READ-ONLY preflight for the seller-trust / atomic-moderation rollout.
-- Run in the STAGING SQL editor only after reviewing the matching PR migrations.
-- SELECT-only: this script does not execute RPCs, change data, or perform DDL.
-- It intentionally reports missing objects rather than attempting to repair them.

-- 1) Required moderation tables and their RLS state.
select
  expected.table_name,
  (c.oid is not null) as exists,
  coalesce(c.relrowsecurity, false) as rls_enabled,
  coalesce(c.relforcerowsecurity, false) as rls_forced
from (values
  ('user_moderation'),
  ('user_moderation_events'),
  ('user_moderation_listing_snapshots'),
  ('user_moderation_operation_locks'),
  ('admin_users'),
  ('admin_audit_logs')
) as expected(table_name)
left join pg_class c
  on c.oid = to_regclass('public.' || expected.table_name)
order by expected.table_name;

-- 2) Critical columns used by the Edge Function and moderation RPCs.
select
  expected.table_name,
  expected.column_name,
  (actual.column_name is not null) as exists,
  actual.data_type,
  actual.is_nullable
from (values
  ('user_moderation','user_id'),
  ('user_moderation','status'),
  ('user_moderation','suspended_until'),
  ('user_moderation','current_event_id'),
  ('user_moderation_events','operation_id'),
  ('user_moderation_events','target_user_id'),
  ('user_moderation_events','action'),
  ('user_moderation_listing_snapshots','suspension_event_id'),
  ('user_moderation_listing_snapshots','listing_id'),
  ('user_moderation_listing_snapshots','paused_updated_at'),
  ('user_moderation_operation_locks','operation_id'),
  ('user_moderation_operation_locks','state')
) as expected(table_name,column_name)
left join information_schema.columns actual
  on actual.table_schema = 'public'
 and actual.table_name = expected.table_name
 and actual.column_name = expected.column_name
order by expected.table_name, expected.column_name;

-- 3) RPC existence and execute privileges. No RPC is called by this query.
with expected(signature, function_name) as (
  values
    ('public.acquire_user_moderation_lock(uuid,uuid,text,uuid)', 'acquire_user_moderation_lock'),
    ('public.list_user_moderation_operation_locks(uuid)', 'list_user_moderation_operation_locks'),
    ('public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)', 'begin_user_moderation_reconciliation'),
    ('public.finish_user_moderation_reconciliation(uuid,uuid,uuid)', 'finish_user_moderation_reconciliation'),
    ('public.release_user_moderation_lock(uuid,uuid,uuid)', 'release_user_moderation_lock'),
    ('public.mark_user_moderation_reconciliation(uuid,uuid,uuid,text)', 'mark_user_moderation_reconciliation'),
    ('public.record_user_moderation_failure(uuid,uuid,text,text,uuid,text)', 'record_user_moderation_failure'),
    ('public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)', 'apply_user_moderation'),
    ('public.admin_moderate_listing(uuid,text)', 'admin_moderate_listing'),
    ('public.admin_update_user_report(uuid,text)', 'admin_update_user_report'),
    ('public.admin_update_listing_report(uuid,text)', 'admin_update_listing_report'),
    ('public.admin_review_listing_risk_flag(uuid,text,text)', 'admin_review_listing_risk_flag'),
    ('public.admin_update_support_ticket(uuid,text,boolean,text)', 'admin_update_support_ticket'),
    ('public.admin_review_seller_verification(uuid,text,text)', 'admin_review_seller_verification'),
    ('public.admin_clear_seller_verification_document(uuid,text)', 'admin_clear_seller_verification_document'),
    ('public.admin_record_user_warning(uuid,text)', 'admin_record_user_warning'),
    ('public.admin_record_report_evidence_view(uuid)', 'admin_record_report_evidence_view'),
    ('public.service_record_moderation_reconciliation_audit(uuid,uuid,uuid,text)', 'service_record_moderation_reconciliation_audit')
), resolved as (
  select
    signature,
    function_name,
    to_regprocedure(signature) as function_oid
  from expected
)
select
  function_name,
  signature,
  function_oid is not null as exists,
  case when function_oid is not null
    then has_function_privilege('service_role', function_oid, 'EXECUTE')
    else false end as service_role_can_execute,
  case when function_oid is not null
    then has_function_privilege('authenticated', function_oid, 'EXECUTE')
    else false end as authenticated_can_execute,
  case when function_oid is not null
    then has_function_privilege('anon', function_oid, 'EXECUTE')
    else false end as anon_can_execute
from resolved
order by function_name;

-- 4) Confirm the append-only history and listing activation guard triggers.
select
  expected.table_name,
  expected.trigger_name,
  (t.oid is not null) as exists,
  case t.tgenabled
    when 'O' then 'enabled'
    when 'D' then 'disabled'
    when 'R' then 'replica'
    when 'A' then 'always'
    else 'missing'
  end as enabled_state,
  case when t.oid is not null then pg_get_triggerdef(t.oid, true) end as definition
from (values
  ('user_moderation_events','moderation_events_immutable'),
  ('user_moderation_listing_snapshots','moderation_snapshots_guard'),
  ('admin_audit_logs','admin_audit_logs_immutable'),
  ('listings','listings_block_suspended_activation')
) as expected(table_name,trigger_name)
left join pg_trigger t
  on t.tgrelid = to_regclass('public.' || expected.table_name)
 and t.tgname = expected.trigger_name
 and not t.tgisinternal
order by expected.table_name, expected.trigger_name;

-- 5) Confirm there are no direct browser UPDATE grants on protected audit/history tables.
select
  table_name,
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'user_moderation_events',
    'user_moderation_listing_snapshots',
    'admin_audit_logs'
  )
  and grantee in ('anon','authenticated','service_role','PUBLIC')
order by table_name, grantee, privilege_type;

-- 6) Explicit effective table privileges for the append-only audit log.
-- Expected after the integrity migration: authenticated SELECT only; no direct
-- INSERT/UPDATE/DELETE/TRUNCATE for anon, authenticated, or service_role.
select
  role_name,
  has_table_privilege(role_name, 'public.admin_audit_logs', 'SELECT') as can_select,
  has_table_privilege(role_name, 'public.admin_audit_logs', 'INSERT') as can_insert,
  has_table_privilege(role_name, 'public.admin_audit_logs', 'UPDATE') as can_update,
  has_table_privilege(role_name, 'public.admin_audit_logs', 'DELETE') as can_delete,
  has_table_privilege(role_name, 'public.admin_audit_logs', 'TRUNCATE') as can_truncate
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
order by role_name;

-- Review all rows before considering deployment. A missing object, unexpected
-- grant, enabled direct mutation privilege, disabled trigger, or RPC executable
-- by anon/authenticated contrary to its intended contract is a blocker.
-- This script does not prove the deployed Edge Function matches GitHub source;
-- compare its deployed source/version separately in the Supabase Functions panel.
