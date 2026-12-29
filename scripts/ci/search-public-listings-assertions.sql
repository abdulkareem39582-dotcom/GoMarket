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

-- Force PostgreSQL to plan and execute the updated function against the production schema.
select * from public.search_public_listings(
  null, null, null, null, null, null, null, 'newest', 0, 1
);
