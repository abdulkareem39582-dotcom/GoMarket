-- Verify title-relevance search migration is installed and callable through the public API.
do $$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)'::regprocedure
  ) into v_definition;

  if v_definition is null
     or position('search_rank' in v_definition) = 0
     or position('l.title' in v_definition) = 0
     or position('comparable_price' in v_definition) = 0
     or position('f.comparable_price' in v_definition) = 0
     or position('job_salary.salary_min' in v_definition) = 0
     or position('to_jsonb(f) - ''search_rank'' - ''comparable_price''' in v_definition) = 0 then
    raise exception 'Search definition is missing title ranking or job salary sort logic';
  end if;

  if not has_function_privilege(
       'anon',
       'public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)',
       'EXECUTE'
     )
     or not has_function_privilege(
       'authenticated',
       'public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)',
       'EXECUTE'
     )
     then
    raise exception 'Public search execute grants are incorrect';
  end if;
end;
$$;


-- Exercise the job salary sort against synthetic rows whose legacy price column
-- intentionally differs from the salary details. This protects the UI contract
-- (salaryMin, falling back to salaryMax) and verifies currency isolation.
begin;

insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at)
values (
  'f7000000-0000-4000-8000-000000000007',
  'search-salary-smoke@example.invalid',
  '{}'::jsonb,
  pg_catalog.now()
);

insert into public.listings(
  id, user_id, title, price, currency, city, category, condition, status, details
)
values
  (
    'f7100000-0000-4000-8000-000000000001',
    'f7000000-0000-4000-8000-000000000007',
    'Salary sort minimum fixture',
    5000, 'GEL', 'Batumi', 'Jobs', 'Used', 'active',
    '{"salaryMin":"1200","salaryMax":"1800","salaryCurrency":"GEL"}'::jsonb
  ),
  (
    'f7100000-0000-4000-8000-000000000002',
    'f7000000-0000-4000-8000-000000000007',
    'Salary sort higher fixture',
    100, 'GEL', 'Batumi', 'Jobs', 'Used', 'active',
    '{"salaryMin":"2000","salaryMax":"2500","salaryCurrency":"GEL"}'::jsonb
  ),
  (
    'f7100000-0000-4000-8000-000000000003',
    'f7000000-0000-4000-8000-000000000007',
    'Salary sort max fallback fixture',
    4000, 'GEL', 'Batumi', 'Jobs', 'Used', 'active',
    '{"salaryMax":"900","salaryCurrency":"GEL"}'::jsonb
  ),
  (
    'f7100000-0000-4000-8000-000000000004',
    'f7000000-0000-4000-8000-000000000007',
    'Salary sort USD fixture',
    700, 'USD', 'Batumi', 'Jobs', 'Used', 'active',
    '{"salaryMin":"700","salaryMax":"900","salaryCurrency":"USD"}'::jsonb
  );

do $salary_sort$
declare
  v_ids uuid[];
  v_count bigint;
begin
  select
    pg_catalog.array_agg((result.listing->>'id')::uuid order by result.ordinality),
    pg_catalog.max(result.total_count)
  into v_ids, v_count
  from public.search_public_listings(
    null, 'Jobs', 'Batumi', null, 'GEL', null, null, 'price-low', 0, 10
  ) with ordinality as result(listing, total_count, ordinality);

  if v_ids is distinct from array[
    'f7100000-0000-4000-8000-000000000003'::uuid,
    'f7100000-0000-4000-8000-000000000001'::uuid,
    'f7100000-0000-4000-8000-000000000002'::uuid
  ] or v_count <> 3 then
    raise exception 'Job salary ascending sort or currency isolation failed: ids %, count %', v_ids, v_count;
  end if;

  if exists (
    select 1
    from public.search_public_listings(
      null, 'Jobs', 'Batumi', null, 'GEL', 1000, 1500, 'newest', 0, 10
    ) result
    where result.listing->>'id' <> 'f7100000-0000-4000-8000-000000000001'
  ) or (
    select pg_catalog.count(*)
    from public.search_public_listings(
      null, 'Jobs', 'Batumi', null, 'GEL', 1000, 1500, 'newest', 0, 10
    ) result
    where result.listing is not null
  ) <> 1 then
    raise exception 'Job salary overlapping min/max range filter failed';
  end if;

  if exists (
    select 1
    from public.search_public_listings(
      null, 'Jobs', 'Batumi', null, 'GEL', null, null, 'price-low', 0, 10
    ) result
    where result.listing ? 'comparable_price'
       or result.listing ? 'search_rank'
  ) then
    raise exception 'Internal search ordering fields leaked into listing JSON';
  end if;
end;
$salary_sort$;

rollback;

-- Force PostgreSQL to plan and execute the updated function against the production schema.
select * from public.search_public_listings(
  null, null, null, null, null, null, null, 'newest', 0, 1
);
