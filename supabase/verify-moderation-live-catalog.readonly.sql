-- READ-ONLY verification for GoMarket moderation rollout.
-- Safe to run in Supabase SQL Editor as a SELECT-only inspection.
-- Do not run a migration until the results have been reviewed against this report.
-- No writes, DDL, function calls, or changes are performed here.

-- 1) Table existence, columns, defaults, nullability, and data types.
select
  c.table_schema, c.table_name, c.ordinal_position, c.column_name,
  c.data_type, c.udt_name, c.is_nullable, c.column_default
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
order by c.table_name, c.ordinal_position;

-- 2) Constraints (CHECK, FK, UNIQUE, PRIMARY KEY) and their exact definitions.
select
  n.nspname as schema_name, t.relname as table_name,
  con.conname as constraint_name, con.contype as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as is_validated
from pg_constraint con
join pg_class t on t.oid = con.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
order by t.relname, con.contype, con.conname;

-- 3) RLS enabled/forced state and every policy expression.
select
  n.nspname as schema_name, c.relname as table_name,
  c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
  p.polname as policy_name, p.polcmd as command,
  case p.polpermissive when true then 'PERMISSIVE' else 'RESTRICTIVE' end as policy_mode,
  coalesce(array_to_string(array(
    select case r
      when 0 then 'PUBLIC'
      else pg_get_userbyid(r)
    end
    from unnest(p.polroles) as r
  ), ', '), '') as roles,
  pg_get_expr(p.polqual, p.polrelid, true) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid, true) as with_check_expression
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public'
  and c.relname in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
order by c.relname, p.polname;

-- 4) Triggers, including enabled state and full trigger definition.
select
  n.nspname as schema_name, c.relname as table_name,
  tr.tgname as trigger_name,
  case tr.tgenabled
    when 'O' then 'enabled'
    when 'D' then 'disabled'
    when 'R' then 'replica'
    when 'A' then 'always'
  end as enabled_state,
  pg_get_triggerdef(tr.oid, true) as trigger_definition,
  pg_get_functiondef(tr.tgfoid) as trigger_function_definition
from pg_trigger tr
join pg_class c on c.oid = tr.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not tr.tgisinternal
  and n.nspname = 'public'
  and c.relname in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
order by c.relname, tr.tgname;

-- 5) Explicit table privileges for browser and server roles.
select
  table_schema, table_name, grantee, privilege_type, is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
  and grantee in ('anon','authenticated','service_role','PUBLIC')
order by table_name, grantee, privilege_type;

-- 6) Index definitions and validity (especially report queue indexes).
select
  schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in (
    'profiles','listings','listing_reports','user_reports',
    'admin_users','user_moderation','admin_audit_logs','seller_verification_requests'
  )
order by tablename, indexname;

-- 7) Existing moderation-related functions and their execute grants.
select
  n.nspname as schema_name, p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  pg_get_functiondef(p.oid) as function_definition,
  coalesce(array_to_string(p.proacl, E'\n'), 'default ACL') as function_acl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public','private')
  and (
    p.proname ilike '%moder%'
    or p.proname ilike '%listing%'
    or p.proname ilike '%report%'
  )
order by n.nspname, p.proname;

-- 8) Existing status/reason values and queue counts (aggregate only).
select 'listing_reports.status' as field, status as value, count(*) as rows
from public.listing_reports group by status
union all
select 'listing_reports.reason', reason, count(*)
from public.listing_reports group by reason
union all
select 'user_reports.status', status, count(*)
from public.user_reports group by status
union all
select 'user_moderation.status', status, count(*)
from public.user_moderation group by status
union all
select 'listings.status', status, count(*)
from public.listings group by status
order by field, value;

-- Review the complete output before approving a migration. In particular:
-- * Confirm the live user_moderation status/expiry checks and nullable columns.
-- * Confirm listing_reports reason check name and existing values.
-- * Confirm report status and created_at columns/indexes.
-- * Confirm current permissive listing INSERT/UPDATE policies and all triggers.
-- * Confirm admin_users key/columns and its RLS/grants.
-- * Confirm no existing moderation triggers/functions conflict with the new ones.
