-- READ-ONLY POSTFLIGHT — production-derived moderation foundation.
-- Run only against an isolated restored production clone AFTER the proposed
-- forward-port migrations have been rehearsed. This file is outside
-- supabase/migrations/ and is not applied by Supabase CLI.
-- Catalog metadata only: no user rows, Auth records, or report content read.
-- Every row must pass before the clone can be considered schema-ready.
--
-- The checks intentionally cover RLS + grants + SECURITY DEFINER RPC exposure;
-- a table/policy-only check is insufficient for the Supabase Data API.

with expected_tables(table_name) as (
  values
    ('user_moderation'),
    ('user_moderation_events'),
    ('user_moderation_listing_snapshots'),
    ('user_moderation_operation_locks')
),
expected_rpc(function_name) as (
  values
    ('acquire_user_moderation_lock'),
    ('apply_user_moderation'),
    ('apply_user_moderation_unlocked'),
    ('begin_user_moderation_reconciliation'),
    ('finish_user_moderation_reconciliation'),
    ('list_user_moderation_operation_locks'),
    ('mark_user_moderation_reconciliation'),
    ('record_user_moderation_failure'),
    ('release_user_moderation_lock'),
    ('service_record_moderation_reconciliation_audit')
),
checks as (
  select
    'all moderation tables exist and have RLS enabled'::text as check_name,
    count(c.oid) = 4
      and bool_and(coalesce(c.relrowsecurity, false)) as passed,
    string_agg(
      e.table_name || ':' || coalesce(c.relrowsecurity::text, 'missing'),
      ', ' order by e.table_name
    ) as observed
  from expected_tables e
  left join pg_class c
    on c.oid = to_regclass('public.' || e.table_name)

  union all
  select
    'moderation reason is nullable and current_event_id exists',
    exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='reason' and is_nullable='YES'
    )
    and exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='current_event_id' and is_nullable='YES'
    ),
    'reason=' || coalesce((
      select is_nullable from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='reason'
    ), 'missing')
    || ', current_event_id=' || coalesce((
      select is_nullable from information_schema.columns
      where table_schema='public' and table_name='user_moderation'
        and column_name='current_event_id'
    ), 'missing')

  union all
  select
    'moderation state and expiry constraints support active/suspended/banned',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_status_check'
        and pg_get_constraintdef(c.oid) like '%active%'
        and pg_get_constraintdef(c.oid) like '%suspended%'
        and pg_get_constraintdef(c.oid) like '%permanently_banned%'
    )
    and exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_expiry_check'
        and pg_get_constraintdef(c.oid) like '%suspended_until%'
        and pg_get_constraintdef(c.oid) like '%active%'
        and pg_get_constraintdef(c.oid) like '%permanently_banned%'
    ),
    coalesce((
      select pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_status_check'
    ), 'status constraint missing')
    || ' | ' || coalesce((
      select pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_expiry_check'
    ), 'expiry constraint missing')

  union all
  select
    'moderation history tables are admin-readable but not browser-writable',
    coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_events'),'SELECT'),false)
    and coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_listing_snapshots'),'SELECT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_events'),'INSERT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_events'),'UPDATE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_events'),'DELETE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_events'),'INSERT'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_events'),'UPDATE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_events'),'DELETE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_events'),'INSERT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_events'),'UPDATE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_events'),'DELETE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_listing_snapshots'),'INSERT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_listing_snapshots'),'UPDATE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_listing_snapshots'),'DELETE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_listing_snapshots'),'INSERT'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_listing_snapshots'),'UPDATE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_listing_snapshots'),'DELETE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_listing_snapshots'),'INSERT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_listing_snapshots'),'UPDATE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_listing_snapshots'),'DELETE'),false),
    'events authenticated SELECT=' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_events'),'SELECT'),false)::text
    || ', snapshots authenticated SELECT=' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_listing_snapshots'),'SELECT'),false)::text

  union all
  select
    'current moderation state is admin-readable and not browser-writable',
    exists (
      select 1 from pg_policies p
      where p.schemaname='public'
        and p.tablename='user_moderation'
        and p.cmd='SELECT'
        and p.roles @> array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
    )
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation'),'INSERT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation'),'UPDATE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation'),'DELETE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'INSERT'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'UPDATE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'DELETE'),false)
    and coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'SELECT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'INSERT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'UPDATE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'DELETE'),false),
    'admin SELECT policy=' || exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
        and p.cmd='SELECT' and p.roles @> array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
    )::text
    || ', authenticated writes=' ||
    coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'INSERT'),false)::text
    || '/' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'UPDATE'),false)::text
    || '/' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation'),'DELETE'),false)::text
    || ', service_role SELECT/writes='
    || coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'SELECT'),false)::text
    || '/' || coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'INSERT'),false)::text
    || '/' || coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'UPDATE'),false)::text
    || '/' || coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation'),'DELETE'),false)::text

  union all
  select
    'conversation evidence SELECT requires a recent matching audit event',
    exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='conversations'
        and p.policyname='Admins can investigate audited reported conversations'
        and p.cmd='SELECT' and p.roles=array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
        and p.qual ilike '%user_reports%'
        and p.qual ilike '%admin_audit_logs%'
        and p.qual ilike '%report_evidence_viewed%'
        and p.qual ilike '%00:10:00%'
        and p.qual ilike '%r.conversation_id = conversations.id%'
    )
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='conversations'
        and p.policyname='Admins can investigate reported conversations'
    ),
    coalesce((select p.qual from pg_policies p
      where p.schemaname='public' and p.tablename='conversations'
        and p.policyname='Admins can investigate audited reported conversations'
        and p.cmd='SELECT' limit 1), 'audited conversation policy missing')
    || '; legacy broad policy=' || exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='conversations'
        and p.policyname='Admins can investigate reported conversations'
    )::text

  union all
  select
    'message evidence SELECT requires a recent matching conversation audit event',
    exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='messages'
        and p.policyname='Admins can review audited reported chat evidence'
        and p.cmd='SELECT' and p.roles=array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
        and p.qual ilike '%user_reports%'
        and p.qual ilike '%admin_audit_logs%'
        and p.qual ilike '%report_evidence_viewed%'
        and p.qual ilike '%00:10:00%'
        and p.qual ilike '%r.conversation_id = messages.conversation_id%'
    )
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='messages'
        and p.policyname='Admins can review reported chat evidence'
    ),
    coalesce((select p.qual from pg_policies p
      where p.schemaname='public' and p.tablename='messages'
        and p.policyname='Admins can review audited reported chat evidence'
        and p.cmd='SELECT' limit 1), 'audited message policy missing')
    || '; legacy broad policy=' || exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='messages'
        and p.policyname='Admins can review reported chat evidence'
    )::text

  union all
  select
    'chat evidence audit RPC locks the report and rejects reports without conversations',
    exists (
      select 1 from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='admin_record_report_evidence_view'
        and p.prosecdef
        and coalesce(array_to_string(p.proconfig, ','), '') ilike '%search_path=%'
        and pg_get_functiondef(p.oid) ilike '%for update%'
        and pg_get_functiondef(p.oid) ilike '%conversation_id is null%'
        and pg_get_functiondef(p.oid) ilike '%report_evidence_viewed%'
        and has_function_privilege('authenticated',p.oid,'EXECUTE')
        and not has_function_privilege('anon',p.oid,'EXECUTE')
        and not has_function_privilege('service_role',p.oid,'EXECUTE')
    ),
    coalesce((select left(pg_get_functiondef(p.oid), 1800)
      from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='admin_record_report_evidence_view'
      limit 1), 'audit RPC missing')

  union all
  select
    'current moderation state has only one admin SELECT policy and no write policies',
    (select count(*) from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
        and p.cmd='SELECT' and p.roles = array['authenticated']::name[]
        and p.qual ilike '%admin_users%') = 1
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation'
        and p.cmd in ('INSERT','UPDATE','DELETE','ALL')
    ),
    'policies=' || coalesce((
      select string_agg(p.policyname || ':' || p.cmd || ':' || p.roles::text, ', ' order by p.policyname)
      from pg_policies p where p.schemaname='public' and p.tablename='user_moderation'
    ), 'none')

  union all
  select
    'moderation history SELECT policies are administrator-scoped',
    exists (
      select 1 from pg_policies p
      where p.schemaname='public'
        and p.tablename='user_moderation_events'
        and p.cmd='SELECT'
        and p.roles @> array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
    )
    and exists (
      select 1 from pg_policies p
      where p.schemaname='public'
        and p.tablename='user_moderation_listing_snapshots'
        and p.cmd='SELECT'
        and p.roles @> array['authenticated']::name[]
        and p.qual ilike '%admin_users%'
    ),
    'events=' || coalesce((
      select p.qual from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_events'
        and p.cmd='SELECT'
    ), 'missing')
    || ', snapshots=' || coalesce((
      select p.qual from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_listing_snapshots'
        and p.cmd='SELECT'
    ), 'missing')

  union all
  select
    'moderation history has exactly one admin SELECT policy and no other policies',
    (select count(*) from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_events'
        and p.cmd='SELECT' and p.roles = array['authenticated']::name[]
        and p.qual ilike '%admin_users%') = 1
    and (select count(*) from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_listing_snapshots'
        and p.cmd='SELECT' and p.roles = array['authenticated']::name[]
        and p.qual ilike '%admin_users%') = 1
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public'
        and p.tablename in ('user_moderation_events','user_moderation_listing_snapshots')
        and p.cmd <> 'SELECT'
    ),
    'events policies=' || (select count(*)::text from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_events')
    || ', snapshots policies=' || (select count(*)::text from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_listing_snapshots')

  union all
  select
    'operation lock table has no RLS policies',
    to_regclass('public.user_moderation_operation_locks') is not null
    and not exists (
      select 1 from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_operation_locks'
    ),
    'policy count=' || (select count(*)::text from pg_policies p
      where p.schemaname='public' and p.tablename='user_moderation_operation_locks')

  union all
  select
    'operation lock table is not exposed to browser roles',
    to_regclass('public.user_moderation_operation_locks') is not null
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'SELECT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'INSERT'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'UPDATE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'DELETE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'TRUNCATE'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'REFERENCES'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'TRIGGER'),false)
    and not coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'MAINTAIN'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'SELECT'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'INSERT'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'UPDATE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'DELETE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'TRUNCATE'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'REFERENCES'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'TRIGGER'),false)
    and not coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'MAINTAIN'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'SELECT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'INSERT'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'UPDATE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'DELETE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'TRUNCATE'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'REFERENCES'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'TRIGGER'),false)
    and not coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'MAINTAIN'),false),
    'anon=' || coalesce(has_table_privilege('anon',to_regclass('public.user_moderation_operation_locks'),'SELECT,INSERT,UPDATE,DELETE'),false)::text
    || ', authenticated=' || coalesce(has_table_privilege('authenticated',to_regclass('public.user_moderation_operation_locks'),'SELECT,INSERT,UPDATE,DELETE'),false)::text
    || ', service_role=' || coalesce(has_table_privilege('service_role',to_regclass('public.user_moderation_operation_locks'),'SELECT,INSERT,UPDATE,DELETE'),false)::text

  union all
  select
    'current_event_id has the expected restrictive event-history foreign key',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_current_event_id_fkey'
        and c.contype='f'
        and c.confdeltype='r'
        and pg_get_constraintdef(c.oid) ilike '%current_event_id%'
        and pg_get_constraintdef(c.oid) ilike '%user_moderation_events%'
    ),
    coalesce((select pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation')
        and c.conname='user_moderation_current_event_id_fkey'), 'foreign key missing')

  union all
  select
    'successful moderation operation IDs have a valid partial unique index',
    exists (
      select 1 from pg_index i
      join pg_class idx on idx.oid=i.indexrelid
      where i.indrelid=to_regclass('public.user_moderation_events')
        and idx.relname='user_moderation_events_operation_uidx'
        and i.indisunique and i.indisvalid and i.indisready
        and pg_get_indexdef(i.indexrelid) ilike '%(operation_id)%'
        and pg_get_expr(i.indpred,i.indrelid) ilike '%action <> ''operation_failed''%'
    ),
    coalesce((select pg_get_indexdef(i.indexrelid) || ' WHERE ' ||
      coalesce(pg_get_expr(i.indpred,i.indrelid),'no predicate')
      from pg_index i join pg_class idx on idx.oid=i.indexrelid
      where i.indrelid=to_regclass('public.user_moderation_events')
        and idx.relname='user_moderation_events_operation_uidx'), 'unique index missing')

  union all
  select
    'operation lock table has unique target and operation identifiers and recovery state',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation_operation_locks')
        and c.contype='p'
        and pg_get_constraintdef(c.oid) ilike '%target_user_id%'
    )
    and exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation_operation_locks')
        and c.contype='u'
        and pg_get_constraintdef(c.oid) ilike '%operation_id%'
    )
    and exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation_operation_locks'
        and column_name='reconciliation_admin_id'
    )
    and exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation_operation_locks')
        and c.conname='user_moderation_operation_locks_state_check'
        and pg_get_constraintdef(c.oid) ilike '%reconciling%'
    ),
    'target PK=' || exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation_operation_locks')
        and c.contype='p' and pg_get_constraintdef(c.oid) ilike '%target_user_id%'
    )::text
    || ', operation unique=' || exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.user_moderation_operation_locks')
        and c.contype='u' and pg_get_constraintdef(c.oid) ilike '%operation_id%'
    )::text
    || ', reconciliation admin column=' || exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='user_moderation_operation_locks'
        and column_name='reconciliation_admin_id'
    )::text

  union all
  select
    'all expected moderation RPCs exist exactly once',
    count(p.oid) = 10 and count(distinct e.function_name) = 10,
    string_agg(e.function_name || ':' || coalesce(p.oid::text,'missing'), ', ' order by e.function_name)
  from expected_rpc e
  left join pg_proc p
    on p.pronamespace='public'::regnamespace and p.proname=e.function_name

  union all
  select
    'moderation history and state have no API-role column-level write grants',
    not exists (
      select 1
      from information_schema.column_privileges cp
      where cp.table_schema='public'
        and cp.table_name in (
          'user_moderation',
          'user_moderation_events',
          'user_moderation_listing_snapshots',
          'user_moderation_operation_locks'
        )
        and cp.grantee in ('anon','authenticated','service_role')
        and cp.privilege_type in ('INSERT','UPDATE','DELETE')
    ),
    coalesce((
      select string_agg(
        cp.table_name || '.' || cp.column_name || ':' || cp.grantee || ':' || cp.privilege_type,
        ', ' order by cp.table_name, cp.column_name, cp.grantee, cp.privilege_type
      )
      from information_schema.column_privileges cp
      where cp.table_schema='public'
        and cp.table_name in (
          'user_moderation',
          'user_moderation_events',
          'user_moderation_listing_snapshots',
          'user_moderation_operation_locks'
        )
        and cp.grantee in ('anon','authenticated','service_role')
        and cp.privilege_type in ('INSERT','UPDATE','DELETE')
    ), 'no API-role column-level write grants')

  union all
  select
    'all moderation RPCs are owned by postgres',
    count(*) = 10
      and bool_and(pg_catalog.pg_get_userbyid(p.proowner)='postgres'),
    string_agg(
      p.proname || ':owner=' || pg_catalog.pg_get_userbyid(p.proowner),
      ', ' order by p.proname
    )
  from expected_rpc e
  join pg_proc p
    on p.pronamespace='public'::regnamespace and p.proname=e.function_name

  union all
  select
    'service RPCs are service-role-only and unlocked implementation is owner-only',
    bool_and(
      case
        when p.proname='apply_user_moderation_unlocked'
          then not has_function_privilege('anon',p.oid,'EXECUTE')
           and not has_function_privilege('authenticated',p.oid,'EXECUTE')
           and not has_function_privilege('service_role',p.oid,'EXECUTE')
        else has_function_privilege('service_role',p.oid,'EXECUTE')
         and not has_function_privilege('anon',p.oid,'EXECUTE')
         and not has_function_privilege('authenticated',p.oid,'EXECUTE')
      end
    ) and count(*) = 10,
    string_agg(
      p.proname || ':service=' || has_function_privilege('service_role',p.oid,'EXECUTE')::text
      || '/anon=' || has_function_privilege('anon',p.oid,'EXECUTE')::text
      || '/authenticated=' || has_function_privilege('authenticated',p.oid,'EXECUTE')::text,
      ', ' order by p.proname
    )
  from expected_rpc e
  join pg_proc p
    on p.pronamespace='public'::regnamespace and p.proname=e.function_name

  union all
  select
    'all moderation RPCs are SECURITY DEFINER with fixed search_path',
    count(*) = 10
    and bool_and(p.prosecdef)
    and bool_and(coalesce(p.proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""']::text[]),
    string_agg(
      p.proname || ':security_definer=' || p.prosecdef::text
      || '/empty_search_path=' || (coalesce(p.proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""']::text[])::text,
      ', ' order by p.proname
    )
  from expected_rpc e
  join pg_proc p
    on p.pronamespace='public'::regnamespace and p.proname=e.function_name

  union all
  select
    'manual reconciliation requires 180-second original-operation age',
    exists (
      select 1 from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='begin_user_moderation_reconciliation'
        and pg_get_functiondef(p.oid) ilike '%acquired_at <= pg_catalog.now() - interval ''180 seconds''%'
    ),
    coalesce((
      select left(pg_get_functiondef(p.oid), 1800)
      from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='begin_user_moderation_reconciliation'
      limit 1
    ), 'function missing')

  union all
  select
    'interrupted recovery can only be reclaimed after 180 seconds',
    exists (
      select 1 from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='begin_user_moderation_reconciliation'
        and pg_get_functiondef(p.oid) ilike '%state=''reconciling''%'
        and pg_get_functiondef(p.oid) ilike '%updated_at <= pg_catalog.now() - interval ''180 seconds''%'
    ),
    case when exists (
      select 1 from pg_proc p
      where p.pronamespace='public'::regnamespace
        and p.proname='begin_user_moderation_reconciliation'
        and pg_get_functiondef(p.oid) ilike '%state=''reconciling''%'
        and pg_get_functiondef(p.oid) ilike '%updated_at <= pg_catalog.now() - interval ''180 seconds''%'
    ) then 'stale reconciling takeover predicate present' else 'stale reconciling takeover predicate missing' end

  union all
  select
    'immutable history and snapshot guard triggers exist',
    exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.user_moderation_events')
        and t.tgname='moderation_events_immutable' and not t.tgisinternal
        and t.tgenabled <> 'D'
    )
    and exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.user_moderation_listing_snapshots')
        and t.tgname='moderation_snapshots_guard' and not t.tgisinternal
        and t.tgenabled <> 'D'
    ),
    'events immutable=' || exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.user_moderation_events')
        and t.tgname='moderation_events_immutable' and not t.tgisinternal and t.tgenabled <> 'D'
    )::text
    || ', snapshots guard=' || exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.user_moderation_listing_snapshots')
        and t.tgname='moderation_snapshots_guard' and not t.tgisinternal and t.tgenabled <> 'D'
    )::text

  union all
  select
    'listing activation is blocked for currently restricted accounts',
    exists (
      select 1 from pg_trigger t
      where t.tgrelid=to_regclass('public.listings')
        and t.tgname='listings_block_suspended_activation'
        and not t.tgisinternal and t.tgenabled <> 'D'
    ),
    coalesce((
      select pg_get_triggerdef(t.oid)
      from pg_trigger t
      where t.tgrelid=to_regclass('public.listings')
        and t.tgname='listings_block_suspended_activation'
    ), 'trigger missing')

  union all
  select
    'listing activation guard fails fast on moderation lock contention',
    exists (
      select 1 from pg_proc p
      where p.pronamespace='private'::regnamespace
        and p.proname='prevent_suspended_listing_activation'
        and pg_get_functiondef(p.oid) ilike '%pg_try_advisory_xact_lock%'
        and pg_get_functiondef(p.oid) ilike '%using errcode = ''40001''%'
        and pg_get_functiondef(p.oid) not ilike '%pg_advisory_xact_lock(%'
    ),
    coalesce((
      select left(pg_get_functiondef(p.oid), 1400)
      from pg_proc p
      where p.pronamespace='private'::regnamespace
        and p.proname='prevent_suspended_listing_activation'
      limit 1
    ), 'activation guard function missing')

  union all
  select
    'listing report harassment reason is accepted',
    exists (
      select 1 from pg_constraint c
      where c.conrelid=to_regclass('public.listing_reports')
        and c.conname='listing_reports_reason_check'
        and pg_get_constraintdef(c.oid) like '%harassment%'
    ),
    coalesce((
      select pg_get_constraintdef(c.oid)
      from pg_constraint c
      where c.conrelid=to_regclass('public.listing_reports')
        and c.conname='listing_reports_reason_check'
    ), 'reason constraint missing')
)
select check_name, passed, observed
from checks
order by check_name;
