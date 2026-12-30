-- READ-ONLY production preflight for the admin_audit_logs write boundary.
-- Run only against a verified production-derived isolated clone before designing
-- a narrow forward-only replacement for the broad legacy admin-audit grants/policy.
-- This file intentionally performs no DDL, DML, grants, policy changes, or audit writes.

do $preflight$
declare
  v_authenticated_oid oid;
  v_insert_policy_count integer;
  v_append_only_trigger_count integer;
  v_insert_column_grants integer;
  v_update_column_grants integer;
  v_conversation_policy_count integer;
  v_message_policy_count integer;
  v_evidence_rpc_count integer;
begin
  if to_regclass('public.admin_audit_logs') is null
     or to_regclass('public.conversations') is null
     or to_regclass('public.messages') is null then
    raise exception 'Required admin_audit_logs/conversations/messages relations are missing';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'public.admin_audit_logs'::regclass
      and relrowsecurity is true
  ) then
    raise exception 'admin_audit_logs RLS is not enabled';
  end if;

  select oid into v_authenticated_oid
  from pg_roles where rolname = 'authenticated';

  if v_authenticated_oid is null then
    raise exception 'authenticated role is missing';
  end if;

  if not has_table_privilege('authenticated', 'public.admin_audit_logs', 'SELECT') then
    raise exception 'Expected authenticated SELECT access to audit history is missing';
  end if;

  if not has_table_privilege('authenticated', 'public.admin_audit_logs', 'INSERT')
     or not has_table_privilege('authenticated', 'public.admin_audit_logs', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.admin_audit_logs', 'DELETE')
     or not has_table_privilege('authenticated', 'public.admin_audit_logs', 'MAINTAIN') then
    raise exception 'Observed production table-level audit write/maintenance grants differ from the recorded baseline';
  end if;

  select count(*) into v_insert_column_grants
  from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'admin_audit_logs'
    and grantee in ('PUBLIC', 'anon', 'authenticated')
    and privilege_type = 'INSERT';

  select count(*) into v_update_column_grants
  from information_schema.column_privileges
  where table_schema = 'public' and table_name = 'admin_audit_logs'
    and grantee in ('PUBLIC', 'anon', 'authenticated')
    and privilege_type = 'UPDATE';

  if v_insert_column_grants = 0 or v_update_column_grants = 0 then
    raise exception 'Expected legacy browser column-level INSERT and UPDATE grants differ from the recorded baseline (INSERT %, UPDATE %)',
      v_insert_column_grants, v_update_column_grants;
  end if;

  select count(*) into v_insert_policy_count
  from pg_policy p
  where p.polrelid = 'public.admin_audit_logs'::regclass
    and p.polname = 'Admins can create moderation audit logs'
    and p.polcmd in ('a', '*')
    and exists (
      select 1 from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  if v_insert_policy_count <> 1 then
    raise exception 'Expected direct admin audit INSERT policy is missing or ambiguous';
  end if;

  select count(*) into v_conversation_policy_count
  from pg_policy p
  where p.polrelid = 'public.conversations'::regclass
    and p.polname = 'Admins can investigate reported conversations'
    and p.polcmd = 'r'
    and exists (
      select 1 from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  select count(*) into v_message_policy_count
  from pg_policy p
  where p.polrelid = 'public.messages'::regclass
    and p.polname = 'Admins can review reported chat evidence'
    and p.polcmd = 'r'
    and exists (
      select 1 from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  if v_conversation_policy_count <> 1 or v_message_policy_count <> 1 then
    raise exception 'Expected broad legacy admin chat-evidence policies are missing or ambiguous (conversations %, messages %)',
      v_conversation_policy_count, v_message_policy_count;
  end if;

  select count(*) into v_evidence_rpc_count
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'admin_record_report_evidence_view';

  if v_evidence_rpc_count <> 0 then
    raise exception 'An admin report-evidence RPC already exists; inspect live objects before using this pre-migration preflight';
  end if;

  select count(*) into v_append_only_trigger_count
  from pg_trigger
  where tgrelid = 'public.admin_audit_logs'::regclass
    and tgname = 'admin_audit_logs_immutable'
    and not tgisinternal;

  if v_append_only_trigger_count <> 0
     or to_regprocedure('private.reject_admin_audit_mutation()') is not null then
    raise exception 'An append-only audit guard already exists; inspect live objects before using this pre-migration preflight';
  end if;
end;
$preflight$;

-- Grant inventory: names and privilege types only; no audit-row content.
select
  grantee,
  privilege_type,
  count(*) as grant_count
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'admin_audit_logs'
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
group by grantee, privilege_type
order by grantee, privilege_type;

select
  grantee,
  privilege_type,
  count(*) as column_grant_count
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'admin_audit_logs'
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
group by grantee, privilege_type
order by grantee, privilege_type;

-- Expose FK delete actions: SET NULL can invoke UPDATE on this append-only table.
select
  conname as constraint_name,
  pg_catalog.pg_get_constraintdef(oid, true) as constraint_definition
from pg_catalog.pg_constraint
where conrelid = 'public.admin_audit_logs'::regclass
  and contype = 'f'
order by conname;

-- List all policies so unexpected paths are visible before migration design.
select
  p.polname as policy_name,
  p.polcmd as command,
  array(
    select case when role_oid = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(role_oid) end
    from unnest(p.polroles) as policy_role(role_oid)
    order by 1
  ) as applies_to,
  pg_catalog.pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) as check_expression
from pg_policy p
where p.polrelid = 'public.admin_audit_logs'::regclass
order by p.polname;

-- Trigger names only; no audit history is read.
select
  tgname as trigger_name,
  pg_catalog.pg_get_triggerdef(oid, true) as trigger_definition
from pg_trigger
where tgrelid = 'public.admin_audit_logs'::regclass
  and not tgisinternal
order by tgname;


-- Chat-evidence policy inventory: expressions only, no message or report content.
select
  p.polrelid::regclass as table_name,
  p.polname as policy_name,
  p.polcmd as command,
  array(
    select case when role_oid = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(role_oid) end
    from unnest(p.polroles) as policy_role(role_oid)
    order by 1
  ) as applies_to,
  pg_catalog.pg_get_expr(p.polqual, p.polrelid) as using_expression
from pg_policy p
where p.polrelid in ('public.conversations'::regclass, 'public.messages'::regclass)
  and p.polcmd in ('r', '*')
order by p.polrelid::regclass::text, p.polname;

-- Evidence RPC inventory: routine names/signatures only.
select
  n.nspname as routine_schema,
  p.proname as routine_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) as identity_arguments,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'admin_record_report_evidence_view'
order by identity_arguments;
