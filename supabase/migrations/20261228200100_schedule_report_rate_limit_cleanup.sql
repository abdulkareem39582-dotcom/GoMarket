-- Keep report rate-limit telemetry bounded, matching the existing staging job.
-- Scheduling by job name updates the existing staging job instead of duplicating it.
begin;

select cron.schedule(
  'gomarket-clean-report-rate-limit-events',
  '17 3 * * *',
  $job$
    delete from private.report_rate_limit_events
    where occurred_at < now() - interval '2 days';
  $job$
);

commit;
