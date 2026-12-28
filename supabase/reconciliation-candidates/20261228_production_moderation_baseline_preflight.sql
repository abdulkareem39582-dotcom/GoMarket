-- READ-ONLY PREFLIGHT — production moderation baseline.
-- Intended for a restored production-derived clone BEFORE forward-port migrations.
-- This file is outside supabase/migrations/ and is not applied by Supabase CLI.
-- It reads catalog metadata only; it does not inspect user rows or mutate schema/data.
--
-- Expected baseline is the production catalog observed on 2026-12-28:
-- legacy user_moderation table; no event/snapshot/operation-lock tables or RPCs;
-- no suspended-listing activation trigger; listing_reports reason excludes harassment.

with checks as (
  select
    'legacy user_moderation table exists'::text as check_name,
    to_regclass('public.user_moderation') is not null as passed,
    coalesce(to_regclass('public.user_moderation')::text, 'missing') as observed
  union all
  select
    'legacy reason column is NOT NULL',
    exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='reason' and is_nullable='NO'
    ),
    coalesce((
      select is_nullable from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='reason'
    ), 'missing')
  union all
  select
    'current_event_id is absent before forward-port',
    not exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='current_event_id'
    ),
    case when exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='current_event_id'
    ) then 'present' else 'absent' end
  union all
  select
    'legacy status constraint excludes active',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_status_check'
        and pg_catalog.pg_get_constraintdef(c.oid) like '%suspended%'
        and pg_catalog.pg_get_constraintdef(c.oid) not like '%active%'
    ),
    coalesce((
      select pg_catalog.pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_status_check'
    ), 'missing')
  union all
  select
    'legacy expiry constraint excludes active-without-expiry',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_expiry_check'
        and pg_catalog.pg_get_constraintdef(c.oid) not like '%active%'
    ),
    coalesce((
      select pg_catalog.pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_expiry_check'
    ), 'missing')
  union all
  select
    'moderation event table is absent',
    to_regclass('public.user_moderation_events') is null,
    coalesce(to_regclass('public.user_moderation_events')::text, 'absent')
  union all
  select
    'moderation listing snapshot table is absent',
    to_regclass('public.user_moderation_listing_snapshots') is null,
    coalesce(to_regclass('public.user_moderation_listing_snapshots')::text, 'absent')
  union all
  select
    'moderation operation lock table is absent',
    to_regclass('public.user_moderation_operation_locks') is null,
    coalesce(to_regclass('public.user_moderation_operation_locks')::text, 'absent')
  union all
  select
    'moderation apply RPC is absent',
    to_regprocedure('public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)') is null,
    coalesce(to_regprocedure('public.apply_user_moderation(uuid,uuid,text,text,integer,uuid)')::text, 'absent')
  union all
  select
    'moderation lock acquisition RPC is absent',
    to_regprocedure('public.acquire_user_moderation_lock(uuid,uuid,text,uuid)') is null,
    coalesce(to_regprocedure('public.acquire_user_moderation_lock(uuid,uuid,text,uuid)')::text, 'absent')
  union all
  select
    'moderation recovery claim RPC is absent',
    to_regprocedure('public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)') is null,
    coalesce(to_regprocedure('public.begin_user_moderation_reconciliation(uuid,uuid,uuid,boolean)')::text, 'absent')
  union all
  select
    'moderation recovery finish RPC is absent',
    to_regprocedure('public.finish_user_moderation_reconciliation(uuid,uuid,uuid)') is null,
    coalesce(to_regprocedure('public.finish_user_moderation_reconciliation(uuid,uuid,uuid)')::text, 'absent')
  union all
  select
    'all moderation lifecycle and recovery RPC names are absent',
    not exists (
      select 1 from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname in (
          'acquire_user_moderation_lock',
          'apply_user_moderation',
          'apply_user_moderation_unlocked',
          'begin_user_moderation_reconciliation',
          'finish_user_moderation_reconciliation',
          'list_user_moderation_operation_locks',
          'mark_user_moderation_reconciliation',
          'record_user_moderation_failure',
          'release_user_moderation_lock',
          'service_record_moderation_reconciliation_audit'
        )
    ),
    coalesce((
      select string_agg(p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')', ', ' order by p.proname)
      from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname in (
          'acquire_user_moderation_lock',
          'apply_user_moderation',
          'apply_user_moderation_unlocked',
          'begin_user_moderation_reconciliation',
          'finish_user_moderation_reconciliation',
          'list_user_moderation_operation_locks',
          'mark_user_moderation_reconciliation',
          'record_user_moderation_failure',
          'release_user_moderation_lock',
          'service_record_moderation_reconciliation_audit'
        )
    ), 'all ten absent')
  union all
  select
    'suspended-listing activation trigger is absent',
    not exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.listings')
        and t.tgname='listings_block_suspended_activation'
        and not t.tgisinternal
    ),
    case when exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.listings')
        and t.tgname='listings_block_suspended_activation'
        and not t.tgisinternal
    ) then 'present' else 'absent' end
  union all
  select
    'listing report reason constraint excludes harassment',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.listing_reports')
        and c.conname='listing_reports_reason_check'
        and pg_catalog.pg_get_constraintdef(c.oid) not like '%harassment%'
    ),
    coalesce((
      select pg_catalog.pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.listing_reports')
        and c.conname='listing_reports_reason_check'
    ), 'missing')
  union all
  select
    'audit action constraint accepts account moderation events',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.admin_audit_logs')
        and c.conname='admin_audit_logs_action_check'
        and pg_catalog.pg_get_constraintdef(c.oid) like '%account_suspended%'
        and pg_catalog.pg_get_constraintdef(c.oid) like '%account_banned%'
        and pg_catalog.pg_get_constraintdef(c.oid) like '%account_restored%'
    ),
    coalesce((
      select pg_catalog.pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.admin_audit_logs')
        and c.conname='admin_audit_logs_action_check'
    ), 'missing')
  union all
  select
    'legacy authenticated table-level moderation write grants are present for drift detection',
    coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'INSERT'),false)
      and coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'UPDATE'),false)
      and coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'DELETE'),false),
    'authenticated INSERT/UPDATE/DELETE='
      || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'INSERT'),false)::text
      || '/' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'UPDATE'),false)::text
      || '/' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'DELETE'),false)::text
  union all
  select
    'legacy moderation policy is admin-only SELECT with no write policies',
    exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
        and p.cmd='SELECT'
        and p.roles @> array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
    )
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
        and p.cmd in ('INSERT','UPDATE','DELETE','ALL')
    ),
    coalesce((
      select string_agg(p.policyname || ':' || p.cmd, ', ' order by p.policyname)
      from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
    ), 'no policies')
  union all
  select
    'user_moderation has RLS enabled',
    coalesce((
      select c.relrowsecurity
      from pg_class c where c.oid=to_regclass('public.user_moderation')
    ), false),
    coalesce((
      select c.relrowsecurity::text
      from pg_class c where c.oid=to_regclass('public.user_moderation')
    ), 'missing')
)
select check_name, passed, observed
from checks
order by check_name;
