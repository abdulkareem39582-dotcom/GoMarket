-- Behavioral check for the shared listing/user report rate limit.
-- All rows are created in the disposable PostgreSQL smoke database and removed before exit.
do $$
declare
  v_reporter uuid := 'f2f2f2f2-3333-4333-8333-333333333333';
  v_target uuid := 'f3f3f3f3-4444-4444-8444-444444444444';
  v_listing_ids uuid[];
  v_blocked boolean := false;
  v_event_count bigint;
begin
  insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at)
  values
    (v_reporter, 'report-limit-smoke@example.invalid', '{}'::jsonb, pg_catalog.now()),
    (v_target, 'report-limit-target@example.invalid', '{}'::jsonb, pg_catalog.now());

  with fixtures as (
    insert into public.listings(id, user_id, title, price, city, category, condition)
    select pg_catalog.gen_random_uuid(), v_target,
      'Report limit smoke fixture ' || series, 1, 'Batumi', 'Electronics', 'Used'
    from pg_catalog.generate_series(1, 10) as series
    returning id
  )
  select pg_catalog.array_agg(id) into v_listing_ids from fixtures;

  perform pg_catalog.set_config('request.jwt.claim.sub', v_reporter::text, true);

  for i in 1..10 loop
    insert into public.listing_reports(listing_id, reporter_id, reason)
    values (v_listing_ids[i], v_reporter, 'other');
  end loop;

  select count(*) into v_event_count
  from private.report_rate_limit_events
  where user_id = v_reporter
    and occurred_at > pg_catalog.now() - interval '1 hour';

  if v_event_count <> 10 then
    raise exception 'Expected ten shared report-rate events after ten listing reports; found %', v_event_count;
  end if;

  begin
    insert into public.user_reports(reporter_id, reported_user_id, reason)
    values (v_reporter, v_target, 'Rate limit cross-table test');
  exception
    when sqlstate 'P0001' then
      v_blocked := true;
  end;

  if not v_blocked then
    raise exception 'The shared hourly budget did not block a user report after ten listing reports';
  end if;

  if (select count(*) from public.user_reports where reporter_id = v_reporter) <> 0 then
    raise exception 'A rate-limited user report was unexpectedly persisted';
  end if;

  delete from public.listing_reports where reporter_id = v_reporter;
  delete from public.listings where id = any(v_listing_ids);
  delete from auth.users where id in (v_reporter, v_target);
end;
$$;
