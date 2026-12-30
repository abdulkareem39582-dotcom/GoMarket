-- READ-ONLY production preflight for the shared listing/user report rate limit.
-- Run before rehearsing:
--   20261227150000_add_report_rate_limits.sql
--   20261228200100_schedule_report_rate_limit_cleanup.sql
-- This file intentionally performs no DDL, DML, cron scheduling, or policy changes.

do $preflight$
declare
  v_listing_reporter_type text;
  v_user_reporter_type text;
  v_report_cleanup_jobs integer;
  v_existing_trigger_count integer;
begin
  if to_regclass('public.listing_reports') is null
     or to_regclass('public.user_reports') is null
     or to_regclass('cron.job') is null then
    raise exception 'Required report tables or pg_cron catalog are missing';
  end if;

  if to_regclass('private.report_rate_limit_events') is not null
     or to_regprocedure('private.enforce_report_rate_limit()') is not null then
    raise exception 'Report rate-limit table/function already exists; inspect for partial rollout before proceeding';
  end if;

  select udt_name into v_listing_reporter_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'listing_reports'
    and column_name = 'reporter_id';

  select udt_name into v_user_reporter_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'user_reports'
    and column_name = 'reporter_id';

  if v_listing_reporter_type is distinct from 'uuid'
     or v_user_reporter_type is distinct from 'uuid' then
    raise exception 'Report reporter_id columns do not match the UUID trigger contract';
  end if;

  select count(*) into v_existing_trigger_count
  from pg_trigger t
  where not t.tgisinternal
    and t.tgname = 'enforce_report_rate_limit'
    and t.tgrelid in ('public.listing_reports'::regclass, 'public.user_reports'::regclass);

  if v_existing_trigger_count <> 0 then
    raise exception 'Report rate-limit trigger already exists on one or both report tables';
  end if;

  select count(*) into v_report_cleanup_jobs
  from cron.job
  where jobname = 'gomarket-clean-report-rate-limit-events';

  if v_report_cleanup_jobs <> 0 then
    raise exception 'Report rate-limit cleanup cron job already exists; inspect partial rollout before scheduling';
  end if;

  if to_regprocedure('auth.uid()') is null
     or to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is null
     or to_regprocedure('pg_catalog.pg_advisory_xact_lock(bigint)') is null then
    raise exception 'Required Auth identity or advisory-lock helper is missing';
  end if;
end;
$preflight$;

-- Aggregate report inventory only; no reporter IDs, listing IDs or report content.
select
  (select count(*) from public.listing_reports) as listing_report_count,
  (select count(*) from public.user_reports) as user_report_count,
  (select count(*) from cron.job where jobname ilike '%rate%') as rate_related_cron_job_count;

-- Show existing triggers on both report tables for manual review.
select
  t.tgrelid::regclass::text as table_name,
  t.tgname as trigger_name,
  pg_catalog.pg_get_triggerdef(t.oid, true) as trigger_definition
from pg_trigger t
where not t.tgisinternal
  and t.tgrelid in ('public.listing_reports'::regclass, 'public.user_reports'::regclass)
order by table_name, trigger_name;

-- Show rate-related cron job names/schedules/commands for manual scope review.
select jobname, schedule, command, active
from cron.job
where jobname ilike '%rate%'
order by jobname;
