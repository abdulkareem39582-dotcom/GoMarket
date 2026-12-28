-- Verify the shared listing/user report rate-limit contract.
do $$
begin
  if to_regclass('private.report_rate_limit_events') is null then
    raise exception 'Private report rate-limit event table missing';
  end if;

  if not (
    select relrowsecurity
    from pg_class
    where oid = 'private.report_rate_limit_events'::regclass
  ) then
    raise exception 'Report rate-limit event table must enforce RLS';
  end if;

  if has_schema_privilege('anon', 'private', 'USAGE')
     or has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_table_privilege('anon', 'private.report_rate_limit_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.report_rate_limit_events', 'SELECT')
     or has_table_privilege('service_role', 'private.report_rate_limit_events', 'SELECT') then
    raise exception 'Private report-rate-limit telemetry is exposed to API roles';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.listing_reports'::regclass
      and tgname = 'enforce_report_rate_limit'
      and tgenabled = 'O'
      and not tgisinternal
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.user_reports'::regclass
      and tgname = 'enforce_report_rate_limit'
      and tgenabled = 'O'
      and not tgisinternal
  ) then
    raise exception 'Shared report rate-limit triggers are missing or disabled';
  end if;

  if has_function_privilege(
       'anon',
       'private.enforce_report_rate_limit()',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'private.enforce_report_rate_limit()',
       'EXECUTE'
     )
     or has_function_privilege(
       'service_role',
       'private.enforce_report_rate_limit()',
       'EXECUTE'
     ) then
    raise exception 'Internal report rate-limit trigger function is directly executable';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'private'
      and indexname = 'report_rate_limit_events_user_time_idx'
  ) then
    raise exception 'Report rate-limit cleanup index missing';
  end if;
end;
$$;
