-- Search and paginate the public marketplace inside one RLS-respecting query.
begin;

create or replace function public.search_public_listings(
  p_search text default null,
  p_category text default null,
  p_city text default null,
  p_condition text default null,
  p_currency text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_sort text default 'newest',
  p_offset integer default 0,
  p_limit integer default 24
)
returns table (listing jsonb, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $function$
  with normalized as (
    select
      nullif(pg_catalog.btrim(pg_catalog.left(coalesce(p_search, ''), 256)), '') as query_text,
      pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.left(coalesce(p_search, ''), 256)), '[^[:alnum:]]+', ' ', 'g') as normalized_query,
      pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.left(coalesce(p_search, ''), 256)), '[^[:alnum:]]+', '', 'g') as compact_query
  ),
  search_terms as (
    select split.token
    from normalized n
    cross join lateral pg_catalog.regexp_split_to_table(n.normalized_query, '[[:space:]]+') as split(token)
    where split.token <> ''
  ),
  filtered as (
    select l.*
    from public.listings l
    cross join normalized n
    cross join lateral (
      select pg_catalog.lower(pg_catalog.concat_ws(' ', l.title, l.description, l.city, l.category, l.condition, l.currency, l.details::text)) as searchable_text
    ) searchable
    cross join lateral (
      select
        case when coalesce(l.details->>'salaryMin', '') ~ '^[0-9]+(\\.[0-9]+)?
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (
        p_currency is null or p_currency = 'All' or p_min_price is null
        or (l.category <> 'Jobs' and l.price >= p_min_price)
        or (l.category = 'Jobs' and not job_salary.salary_invalid
          and (job_salary.salary_min is not null or job_salary.salary_max is not null)
          and (job_salary.salary_max is null or job_salary.salary_max >= p_min_price))
      )
      and (
        p_currency is null or p_currency = 'All' or p_max_price is null
        or (l.category <> 'Jobs' and l.price <= p_max_price)
        or (l.category = 'Jobs' and not job_salary.salary_invalid
          and (job_salary.salary_min is not null or job_salary.salary_max is not null)
          and (job_salary.salary_min is null or job_salary.salary_min <= p_max_price))
      )
      and (
        n.query_text is null
        or not exists (select 1 from search_terms t where pg_catalog.strpos(searchable.searchable_text, t.token) = 0)
        or (
          pg_catalog.char_length(n.compact_query) >= 4
          and pg_catalog.strpos(pg_catalog.regexp_replace(searchable.searchable_text, '[^[:alnum:]]+', '', 'g'), n.compact_query) > 0
        )
      )
  ),
  page as (
    select pg_catalog.to_jsonb(f) as listing
    from filtered f
    order by
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' then f.price end desc nulls last,
      f.created_at desc,
      f.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to anon, authenticated;

commit;
 then (l.details->>'salaryMin')::numeric end as salary_min,
        case when coalesce(l.details->>'salaryMax', '') ~ '^[0-9]+(\\.[0-9]+)?
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (p_currency is null or p_currency = 'All' or p_min_price is null or l.price >= p_min_price)
      and (p_currency is null or p_currency = 'All' or p_max_price is null or l.price <= p_max_price)
      and (
        n.query_text is null
        or not exists (select 1 from search_terms t where pg_catalog.strpos(searchable.searchable_text, t.token) = 0)
        or (
          pg_catalog.char_length(n.compact_query) >= 4
          and pg_catalog.strpos(pg_catalog.regexp_replace(searchable.searchable_text, '[^[:alnum:]]+', '', 'g'), n.compact_query) > 0
        )
      )
  ),
  page as (
    select pg_catalog.to_jsonb(f) as listing
    from filtered f
    order by
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' then f.price end desc nulls last,
      f.created_at desc,
      f.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to anon, authenticated;

commit;
 then (l.details->>'salaryMax')::numeric end as salary_max,
        (
          (coalesce(l.details->>'salaryMin', '') <> '' and coalesce(l.details->>'salaryMin', '') !~ '^[0-9]+(\\.[0-9]+)?
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (p_currency is null or p_currency = 'All' or p_min_price is null or l.price >= p_min_price)
      and (p_currency is null or p_currency = 'All' or p_max_price is null or l.price <= p_max_price)
      and (
        n.query_text is null
        or not exists (select 1 from search_terms t where pg_catalog.strpos(searchable.searchable_text, t.token) = 0)
        or (
          pg_catalog.char_length(n.compact_query) >= 4
          and pg_catalog.strpos(pg_catalog.regexp_replace(searchable.searchable_text, '[^[:alnum:]]+', '', 'g'), n.compact_query) > 0
        )
      )
  ),
  page as (
    select pg_catalog.to_jsonb(f) as listing
    from filtered f
    order by
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' then f.price end desc nulls last,
      f.created_at desc,
      f.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to anon, authenticated;

commit;
)
          or (coalesce(l.details->>'salaryMax', '') <> '' and coalesce(l.details->>'salaryMax', '') !~ '^[0-9]+(\\.[0-9]+)?
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (p_currency is null or p_currency = 'All' or p_min_price is null or l.price >= p_min_price)
      and (p_currency is null or p_currency = 'All' or p_max_price is null or l.price <= p_max_price)
      and (
        n.query_text is null
        or not exists (select 1 from search_terms t where pg_catalog.strpos(searchable.searchable_text, t.token) = 0)
        or (
          pg_catalog.char_length(n.compact_query) >= 4
          and pg_catalog.strpos(pg_catalog.regexp_replace(searchable.searchable_text, '[^[:alnum:]]+', '', 'g'), n.compact_query) > 0
        )
      )
  ),
  page as (
    select pg_catalog.to_jsonb(f) as listing
    from filtered f
    order by
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' then f.price end desc nulls last,
      f.created_at desc,
      f.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to anon, authenticated;

commit;
)
        ) as salary_invalid
    ) job_salary
    where l.status = 'active'
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (p_currency is null or p_currency = 'All' or p_min_price is null or l.price >= p_min_price)
      and (p_currency is null or p_currency = 'All' or p_max_price is null or l.price <= p_max_price)
      and (
        n.query_text is null
        or not exists (select 1 from search_terms t where pg_catalog.strpos(searchable.searchable_text, t.token) = 0)
        or (
          pg_catalog.char_length(n.compact_query) >= 4
          and pg_catalog.strpos(pg_catalog.regexp_replace(searchable.searchable_text, '[^[:alnum:]]+', '', 'g'), n.compact_query) > 0
        )
      )
  ),
  page as (
    select pg_catalog.to_jsonb(f) as listing
    from filtered f
    order by
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' then f.price end desc nulls last,
      f.created_at desc,
      f.id desc
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  from public, anon, authenticated;
grant execute on function public.search_public_listings(text,text,text,text,text,numeric,numeric,text,integer,integer)
  to anon, authenticated;

commit;
