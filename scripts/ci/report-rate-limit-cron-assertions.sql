-- Assert report rate-limit cleanup schedule contract against the disposable pg_cron shim.
do $$
declare
  v_schedule text;
  v_command text;
begin
  select schedule, command
    into v_schedule, v_command
  from cron.job
  where jobname = 'gomarket-clean-report-rate-limit-events';

  if not found then
    raise exception 'Named report rate-limit cleanup job was not registered';
  end if;

  if v_schedule <> '17 3 * * *' then
    raise exception 'Unexpected report cleanup schedule: %', v_schedule;
  end if;

  if position('delete from private.report_rate_limit_events' in lower(v_command)) = 0
     or position('occurred_at < now() - interval ''2 days''' in lower(v_command)) = 0 then
    raise exception 'Report cleanup command does not enforce the expected 2-day retention';
  end if;

  if (select count(*) from cron.job
      where jobname = 'gomarket-clean-report-rate-limit-events') <> 1 then
    raise exception 'Duplicate report cleanup jobs were registered';
  end if;
end;
$$;
