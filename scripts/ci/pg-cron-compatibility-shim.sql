-- Minimal pg_cron API compatibility shim for disposable PostgreSQL migration tests.
-- This validates the migration's schedule contract; it is not a pg_cron runtime test.
create schema if not exists cron;

create table if not exists cron.job (
  jobid bigserial primary key,
  schedule text not null,
  command text not null,
  nodename text not null default 'localhost',
  nodeport integer not null default 5432,
  database text not null default current_database(),
  username text not null default current_user,
  active boolean not null default true,
  jobname text unique
);

create or replace function cron.schedule(
  job_name text,
  schedule text,
  command text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, cron
as $$
declare
  v_jobid bigint;
begin
  insert into cron.job(jobname, schedule, command)
  values (job_name, schedule, command)
  on conflict (jobname) do update
    set schedule = excluded.schedule,
        command = excluded.command,
        active = true
  returning jobid into v_jobid;
  return v_jobid;
end;
$$;
