-- Keep the temporary report-abuse ledger bounded.
-- The report trigger only needs the last hour for enforcement and removes
-- the current actor's rows older than 24 hours on their next report. A daily
-- cleanup after 48 hours safely removes stale rows for inactive accounts.
begin;

do $migration$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'gomarket-clean-report-rate-limit-events';

  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;

  perform cron.schedule(
    'gomarket-clean-report-rate-limit-events',
    '17 3 * * *',
    $command$delete from private.report_rate_limit_events
      where occurred_at < now() - interval '2 days';$command$
  );
end;
$migration$;

commit;
