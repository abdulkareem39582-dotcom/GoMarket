-- Add the staging-verified report rate limit to environments that do not yet have it.
-- One shared per-user budget covers both listing and user reports.
begin;

create table if not exists private.report_rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  report_kind text not null check (report_kind in ('listing', 'user')),
  occurred_at timestamptz not null default pg_catalog.now()
);

alter table private.report_rate_limit_events owner to postgres;
alter table private.report_rate_limit_events enable row level security;
revoke all on table private.report_rate_limit_events from public, anon, authenticated, service_role;

create index if not exists report_rate_limit_events_user_time_idx
  on private.report_rate_limit_events (user_id, occurred_at desc);

create or replace function private.enforce_report_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := auth.uid();
  recent_count integer;
  report_kind text;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if new.reporter_id is distinct from actor then
    raise exception 'Report owner must match the signed-in user' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(actor::text || ':report', 0)
  );

  delete from private.report_rate_limit_events
  where user_id = actor
    and occurred_at < pg_catalog.now() - interval '24 hours';

  select count(*) into recent_count
  from private.report_rate_limit_events
  where user_id = actor
    and occurred_at > pg_catalog.now() - interval '1 hour';

  if recent_count >= 10 then
    raise exception 'You have reached the report limit for this hour. Please try again later.'
      using errcode = 'P0001';
  end if;

  report_kind := case
    when tg_table_name = 'listing_reports' then 'listing'
    else 'user'
  end;

  insert into private.report_rate_limit_events (user_id, report_kind)
  values (actor, report_kind);

  return new;
end;
$function$;

alter function private.enforce_report_rate_limit() owner to postgres;
revoke all on function private.enforce_report_rate_limit() from public, anon, authenticated, service_role;

drop trigger if exists enforce_report_rate_limit on public.listing_reports;
create trigger enforce_report_rate_limit
  before insert on public.listing_reports
  for each row execute function private.enforce_report_rate_limit();

drop trigger if exists enforce_report_rate_limit on public.user_reports;
create trigger enforce_report_rate_limit
  before insert on public.user_reports
  for each row execute function private.enforce_report_rate_limit();

commit;
