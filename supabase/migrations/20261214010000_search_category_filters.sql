-- Apply category-specific filters and salary-aware sorting before pagination.
-- This is a new overload so existing callers remain compatible until the app update is deployed.
begin;

create or replace function public.search_public_listings_v2(
  p_search text default null,
  p_category text default null,
  p_city text default null,
  p_condition text default null,
  p_currency text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_sort text default 'newest',
  p_offset integer default 0,
  p_limit integer default 24,
  p_detail_filters jsonb default '{}'::jsonb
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
        case when coalesce(l.details->>'salaryMin', '') ~ '^[0-9]+([.][0-9]+)?$' then (l.details->>'salaryMin')::numeric end as salary_min,
        case when coalesce(l.details->>'salaryMax', '') ~ '^[0-9]+([.][0-9]+)?
        case when coalesce(l.details->>'areaSqm', '') ~ '^[0-9]+([.][0-9]+)?$' then (l.details->>'areaSqm')::numeric end as area_sqm,
        case when coalesce(l.details->>'year', '') ~ '^[0-9]+$' then (l.details->>'year')::integer end as vehicle_year,
        case when coalesce(l.details->>'bedrooms', '') ~ '^[0-9]+$' then (l.details->>'bedrooms')::integer end as bedroom_count,
        case when coalesce(p_detail_filters->>'minArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minArea')::numeric end as min_area,
        case when coalesce(p_detail_filters->>'maxArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxArea')::numeric end as max_area,
        case when coalesce(p_detail_filters->>'minYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'minYear')::integer end as min_year,
        case when coalesce(p_detail_filters->>'maxYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'maxYear')::integer end as max_year,
        case when coalesce(p_detail_filters->>'minSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minSalary')::numeric end as requested_min_salary,
        case when coalesce(p_detail_filters->>'maxSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxSalary')::numeric end as requested_max_salary
    ) d
    where l.status = 'active'
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (
        p_currency is null or p_currency = 'All' or p_min_price is null
        or (l.category <> 'Jobs' and l.price >= p_min_price)
        or (l.category = 'Jobs' and not d.salary_invalid
          and (d.salary_min is not null or d.salary_max is not null)
          and (d.salary_max is null or d.salary_max >= p_min_price))
      )
      and (
        p_currency is null or p_currency = 'All' or p_max_price is null
        or (l.category <> 'Jobs' and l.price <= p_max_price)
        or (l.category = 'Jobs' and not d.salary_invalid
          and (d.salary_min is not null or d.salary_max is not null)
          and (d.salary_min is null or d.salary_min <= p_max_price))
      )
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'listingType','') = '' or l.details->>'listingType' = p_detail_filters->>'listingType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'propertyType','') = '' or l.details->>'propertyType' = p_detail_filters->>'propertyType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'bedrooms','') = '' or
        (p_detail_filters->>'bedrooms' = '4+' and (d.bedroom_count >= 4 or l.details->>'bedrooms' = '4+')) or
        (p_detail_filters->>'bedrooms' <> '4+' and l.details->>'bedrooms' = p_detail_filters->>'bedrooms'))
      and (l.category <> 'Real Estate' or d.min_area is null or (d.area_sqm is not null and d.area_sqm >= d.min_area))
      and (l.category <> 'Real Estate' or d.max_area is null or (d.area_sqm is not null and d.area_sqm <= d.max_area))
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'district','') = '' or pg_catalog.lower(coalesce(l.details->>'district','')) like '%' || pg_catalog.lower(p_detail_filters->>'district') || '%')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'vehicleType','') = '' or coalesce(l.details->>'vehicleType',l.details->>'subcategory') = p_detail_filters->>'vehicleType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'make','') = '' or pg_catalog.lower(coalesce(l.details->>'make','')) like '%' || pg_catalog.lower(p_detail_filters->>'make') || '%')
      and (l.category <> 'Vehicles' or d.min_year is null or (d.vehicle_year is not null and d.vehicle_year >= d.min_year))
      and (l.category <> 'Vehicles' or d.max_year is null or (d.vehicle_year is not null and d.vehicle_year <= d.max_year))
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'fuelType','') = '' or l.details->>'fuelType' = p_detail_filters->>'fuelType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'transmission','') = '' or l.details->>'transmission' = p_detail_filters->>'transmission')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'customsStatus','') = '' or l.details->>'customsStatus' = p_detail_filters->>'customsStatus')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'steeringWheel','') = '' or l.details->>'steeringWheel' = p_detail_filters->>'steeringWheel')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'employmentType','') = '' or l.details->>'employmentType' = p_detail_filters->>'employmentType')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'workMode','') = '' or l.details->>'workMode' = p_detail_filters->>'workMode')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'experience','') = '' or l.details->>'experience' = p_detail_filters->>'experience')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'salaryCurrency','') = '' or coalesce(l.details->>'salaryCurrency',l.currency,'GEL') = p_detail_filters->>'salaryCurrency')
      and (l.category <> 'Jobs' or (d.requested_min_salary is null and d.requested_max_salary is null and (p_min_price is null or p_currency is null or p_currency = 'All')) or (not d.salary_invalid and (d.salary_min is not null or d.salary_max is not null)))
      and (l.category <> 'Jobs' or d.requested_min_salary is null or (d.salary_max is null or d.salary_max >= d.requested_min_salary))
      and (l.category <> 'Jobs' or d.requested_max_salary is null or (d.salary_min is null or d.salary_min <= d.requested_max_salary))
      and not (l.category = 'Jobs' and d.requested_min_salary is not null and d.requested_max_salary is not null and d.requested_max_salary < d.requested_min_salary)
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
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end desc nulls last,
      case when p_sort = 'price-low' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end asc nulls last,
      case when p_sort = 'price-high' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMin')::numeric end, case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)? end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMax')::numeric end) end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (l.details->>'salaryMax')::numeric end as salary_max,
        (
          (coalesce(l.details->>'salaryMin', '') <> '' and coalesce(l.details->>'salaryMin', '') !~ '^[0-9]+([.][0-9]+)?
        case when coalesce(l.details->>'areaSqm', '') ~ '^[0-9]+([.][0-9]+)?$' then (l.details->>'areaSqm')::numeric end as area_sqm,
        case when coalesce(l.details->>'year', '') ~ '^[0-9]+$' then (l.details->>'year')::integer end as vehicle_year,
        case when coalesce(l.details->>'bedrooms', '') ~ '^[0-9]+$' then (l.details->>'bedrooms')::integer end as bedroom_count,
        case when coalesce(p_detail_filters->>'minArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minArea')::numeric end as min_area,
        case when coalesce(p_detail_filters->>'maxArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxArea')::numeric end as max_area,
        case when coalesce(p_detail_filters->>'minYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'minYear')::integer end as min_year,
        case when coalesce(p_detail_filters->>'maxYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'maxYear')::integer end as max_year,
        case when coalesce(p_detail_filters->>'minSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minSalary')::numeric end as requested_min_salary,
        case when coalesce(p_detail_filters->>'maxSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxSalary')::numeric end as requested_max_salary
    ) d
    where l.status = 'active'
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (
        p_currency is null or p_currency = 'All' or p_min_price is null
        or (l.category <> 'Jobs' and l.price >= p_min_price)
        or (l.category = 'Jobs' and (d.salary_max is null or d.salary_max >= p_min_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (
        p_currency is null or p_currency = 'All' or p_max_price is null
        or (l.category <> 'Jobs' and l.price <= p_max_price)
        or (l.category = 'Jobs' and (d.salary_min is null or d.salary_min <= p_max_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'listingType','') = '' or l.details->>'listingType' = p_detail_filters->>'listingType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'propertyType','') = '' or l.details->>'propertyType' = p_detail_filters->>'propertyType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'bedrooms','') = '' or
        (p_detail_filters->>'bedrooms' = '4+' and (d.bedroom_count >= 4 or l.details->>'bedrooms' = '4+')) or
        (p_detail_filters->>'bedrooms' <> '4+' and l.details->>'bedrooms' = p_detail_filters->>'bedrooms'))
      and (l.category <> 'Real Estate' or d.min_area is null or (d.area_sqm is not null and d.area_sqm >= d.min_area))
      and (l.category <> 'Real Estate' or d.max_area is null or (d.area_sqm is not null and d.area_sqm <= d.max_area))
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'district','') = '' or pg_catalog.lower(coalesce(l.details->>'district','')) like '%' || pg_catalog.lower(p_detail_filters->>'district') || '%')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'vehicleType','') = '' or coalesce(l.details->>'vehicleType',l.details->>'subcategory') = p_detail_filters->>'vehicleType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'make','') = '' or pg_catalog.lower(coalesce(l.details->>'make','')) like '%' || pg_catalog.lower(p_detail_filters->>'make') || '%')
      and (l.category <> 'Vehicles' or d.min_year is null or (d.vehicle_year is not null and d.vehicle_year >= d.min_year))
      and (l.category <> 'Vehicles' or d.max_year is null or (d.vehicle_year is not null and d.vehicle_year <= d.max_year))
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'fuelType','') = '' or l.details->>'fuelType' = p_detail_filters->>'fuelType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'transmission','') = '' or l.details->>'transmission' = p_detail_filters->>'transmission')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'customsStatus','') = '' or l.details->>'customsStatus' = p_detail_filters->>'customsStatus')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'steeringWheel','') = '' or l.details->>'steeringWheel' = p_detail_filters->>'steeringWheel')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'employmentType','') = '' or l.details->>'employmentType' = p_detail_filters->>'employmentType')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'workMode','') = '' or l.details->>'workMode' = p_detail_filters->>'workMode')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'experience','') = '' or l.details->>'experience' = p_detail_filters->>'experience')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'salaryCurrency','') = '' or coalesce(l.details->>'salaryCurrency',l.currency,'GEL') = p_detail_filters->>'salaryCurrency')
      and (l.category <> 'Jobs' or (d.requested_min_salary is null and d.requested_max_salary is null and (p_min_price is null or p_currency is null or p_currency = 'All')) or d.salary_min is not null or d.salary_max is not null)
      and (l.category <> 'Jobs' or d.requested_min_salary is null or (d.salary_max is null or d.salary_max >= d.requested_min_salary))
      and (l.category <> 'Jobs' or d.requested_max_salary is null or (d.salary_min is null or d.salary_min <= d.requested_max_salary))
      and not (l.category = 'Jobs' and d.requested_min_salary is not null and d.requested_max_salary is not null and d.requested_max_salary < d.requested_min_salary)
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
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end desc nulls last,
      case when p_sort = 'price-low' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end asc nulls last,
      case when p_sort = 'price-high' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMin')::numeric end, case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)? end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMax')::numeric end) end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
)
          or (coalesce(l.details->>'salaryMax', '') <> '' and coalesce(l.details->>'salaryMax', '') !~ '^[0-9]+([.][0-9]+)?
        case when coalesce(l.details->>'areaSqm', '') ~ '^[0-9]+([.][0-9]+)?$' then (l.details->>'areaSqm')::numeric end as area_sqm,
        case when coalesce(l.details->>'year', '') ~ '^[0-9]+$' then (l.details->>'year')::integer end as vehicle_year,
        case when coalesce(l.details->>'bedrooms', '') ~ '^[0-9]+$' then (l.details->>'bedrooms')::integer end as bedroom_count,
        case when coalesce(p_detail_filters->>'minArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minArea')::numeric end as min_area,
        case when coalesce(p_detail_filters->>'maxArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxArea')::numeric end as max_area,
        case when coalesce(p_detail_filters->>'minYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'minYear')::integer end as min_year,
        case when coalesce(p_detail_filters->>'maxYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'maxYear')::integer end as max_year,
        case when coalesce(p_detail_filters->>'minSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minSalary')::numeric end as requested_min_salary,
        case when coalesce(p_detail_filters->>'maxSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxSalary')::numeric end as requested_max_salary
    ) d
    where l.status = 'active'
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (
        p_currency is null or p_currency = 'All' or p_min_price is null
        or (l.category <> 'Jobs' and l.price >= p_min_price)
        or (l.category = 'Jobs' and (d.salary_max is null or d.salary_max >= p_min_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (
        p_currency is null or p_currency = 'All' or p_max_price is null
        or (l.category <> 'Jobs' and l.price <= p_max_price)
        or (l.category = 'Jobs' and (d.salary_min is null or d.salary_min <= p_max_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'listingType','') = '' or l.details->>'listingType' = p_detail_filters->>'listingType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'propertyType','') = '' or l.details->>'propertyType' = p_detail_filters->>'propertyType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'bedrooms','') = '' or
        (p_detail_filters->>'bedrooms' = '4+' and (d.bedroom_count >= 4 or l.details->>'bedrooms' = '4+')) or
        (p_detail_filters->>'bedrooms' <> '4+' and l.details->>'bedrooms' = p_detail_filters->>'bedrooms'))
      and (l.category <> 'Real Estate' or d.min_area is null or (d.area_sqm is not null and d.area_sqm >= d.min_area))
      and (l.category <> 'Real Estate' or d.max_area is null or (d.area_sqm is not null and d.area_sqm <= d.max_area))
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'district','') = '' or pg_catalog.lower(coalesce(l.details->>'district','')) like '%' || pg_catalog.lower(p_detail_filters->>'district') || '%')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'vehicleType','') = '' or coalesce(l.details->>'vehicleType',l.details->>'subcategory') = p_detail_filters->>'vehicleType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'make','') = '' or pg_catalog.lower(coalesce(l.details->>'make','')) like '%' || pg_catalog.lower(p_detail_filters->>'make') || '%')
      and (l.category <> 'Vehicles' or d.min_year is null or (d.vehicle_year is not null and d.vehicle_year >= d.min_year))
      and (l.category <> 'Vehicles' or d.max_year is null or (d.vehicle_year is not null and d.vehicle_year <= d.max_year))
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'fuelType','') = '' or l.details->>'fuelType' = p_detail_filters->>'fuelType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'transmission','') = '' or l.details->>'transmission' = p_detail_filters->>'transmission')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'customsStatus','') = '' or l.details->>'customsStatus' = p_detail_filters->>'customsStatus')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'steeringWheel','') = '' or l.details->>'steeringWheel' = p_detail_filters->>'steeringWheel')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'employmentType','') = '' or l.details->>'employmentType' = p_detail_filters->>'employmentType')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'workMode','') = '' or l.details->>'workMode' = p_detail_filters->>'workMode')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'experience','') = '' or l.details->>'experience' = p_detail_filters->>'experience')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'salaryCurrency','') = '' or coalesce(l.details->>'salaryCurrency',l.currency,'GEL') = p_detail_filters->>'salaryCurrency')
      and (l.category <> 'Jobs' or (d.requested_min_salary is null and d.requested_max_salary is null and (p_min_price is null or p_currency is null or p_currency = 'All')) or d.salary_min is not null or d.salary_max is not null)
      and (l.category <> 'Jobs' or d.requested_min_salary is null or (d.salary_max is null or d.salary_max >= d.requested_min_salary))
      and (l.category <> 'Jobs' or d.requested_max_salary is null or (d.salary_min is null or d.salary_min <= d.requested_max_salary))
      and not (l.category = 'Jobs' and d.requested_min_salary is not null and d.requested_max_salary is not null and d.requested_max_salary < d.requested_min_salary)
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
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end desc nulls last,
      case when p_sort = 'price-low' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end asc nulls last,
      case when p_sort = 'price-high' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMin')::numeric end, case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)? end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMax')::numeric end) end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
)
        ) as salary_invalid,
        case when coalesce(l.details->>'areaSqm', '') ~ '^[0-9]+([.][0-9]+)?$' then (l.details->>'areaSqm')::numeric end as area_sqm,
        case when coalesce(l.details->>'year', '') ~ '^[0-9]+$' then (l.details->>'year')::integer end as vehicle_year,
        case when coalesce(l.details->>'bedrooms', '') ~ '^[0-9]+$' then (l.details->>'bedrooms')::integer end as bedroom_count,
        case when coalesce(p_detail_filters->>'minArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minArea')::numeric end as min_area,
        case when coalesce(p_detail_filters->>'maxArea', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxArea')::numeric end as max_area,
        case when coalesce(p_detail_filters->>'minYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'minYear')::integer end as min_year,
        case when coalesce(p_detail_filters->>'maxYear', '') ~ '^[0-9]+$' then (p_detail_filters->>'maxYear')::integer end as max_year,
        case when coalesce(p_detail_filters->>'minSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'minSalary')::numeric end as requested_min_salary,
        case when coalesce(p_detail_filters->>'maxSalary', '') ~ '^[0-9]+([.][0-9]+)?$' then (p_detail_filters->>'maxSalary')::numeric end as requested_max_salary
    ) d
    where l.status = 'active'
      and (l.expires_at is null or l.expires_at > pg_catalog.now())
      and (p_category is null or p_category = 'All' or l.category = p_category)
      and (p_city is null or p_city = 'All' or pg_catalog.lower(pg_catalog.left(l.city, pg_catalog.char_length(p_city))) = pg_catalog.lower(p_city))
      and (p_condition is null or p_condition = 'All' or l.condition = p_condition)
      and (p_currency is null or p_currency = 'All' or l.currency = p_currency)
      and (
        p_currency is null or p_currency = 'All' or p_min_price is null
        or (l.category <> 'Jobs' and l.price >= p_min_price)
        or (l.category = 'Jobs' and (d.salary_max is null or d.salary_max >= p_min_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (
        p_currency is null or p_currency = 'All' or p_max_price is null
        or (l.category <> 'Jobs' and l.price <= p_max_price)
        or (l.category = 'Jobs' and (d.salary_min is null or d.salary_min <= p_max_price)
          and (d.salary_min is not null or d.salary_max is not null))
      )
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'listingType','') = '' or l.details->>'listingType' = p_detail_filters->>'listingType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'propertyType','') = '' or l.details->>'propertyType' = p_detail_filters->>'propertyType')
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'bedrooms','') = '' or
        (p_detail_filters->>'bedrooms' = '4+' and (d.bedroom_count >= 4 or l.details->>'bedrooms' = '4+')) or
        (p_detail_filters->>'bedrooms' <> '4+' and l.details->>'bedrooms' = p_detail_filters->>'bedrooms'))
      and (l.category <> 'Real Estate' or d.min_area is null or (d.area_sqm is not null and d.area_sqm >= d.min_area))
      and (l.category <> 'Real Estate' or d.max_area is null or (d.area_sqm is not null and d.area_sqm <= d.max_area))
      and (l.category <> 'Real Estate' or coalesce(p_detail_filters->>'district','') = '' or pg_catalog.lower(coalesce(l.details->>'district','')) like '%' || pg_catalog.lower(p_detail_filters->>'district') || '%')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'vehicleType','') = '' or coalesce(l.details->>'vehicleType',l.details->>'subcategory') = p_detail_filters->>'vehicleType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'make','') = '' or pg_catalog.lower(coalesce(l.details->>'make','')) like '%' || pg_catalog.lower(p_detail_filters->>'make') || '%')
      and (l.category <> 'Vehicles' or d.min_year is null or (d.vehicle_year is not null and d.vehicle_year >= d.min_year))
      and (l.category <> 'Vehicles' or d.max_year is null or (d.vehicle_year is not null and d.vehicle_year <= d.max_year))
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'fuelType','') = '' or l.details->>'fuelType' = p_detail_filters->>'fuelType')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'transmission','') = '' or l.details->>'transmission' = p_detail_filters->>'transmission')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'customsStatus','') = '' or l.details->>'customsStatus' = p_detail_filters->>'customsStatus')
      and (l.category <> 'Vehicles' or coalesce(p_detail_filters->>'steeringWheel','') = '' or l.details->>'steeringWheel' = p_detail_filters->>'steeringWheel')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'employmentType','') = '' or l.details->>'employmentType' = p_detail_filters->>'employmentType')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'workMode','') = '' or l.details->>'workMode' = p_detail_filters->>'workMode')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'experience','') = '' or l.details->>'experience' = p_detail_filters->>'experience')
      and (l.category <> 'Jobs' or coalesce(p_detail_filters->>'salaryCurrency','') = '' or coalesce(l.details->>'salaryCurrency',l.currency,'GEL') = p_detail_filters->>'salaryCurrency')
      and (l.category <> 'Jobs' or (d.requested_min_salary is null and d.requested_max_salary is null and (p_min_price is null or p_currency is null or p_currency = 'All')) or d.salary_min is not null or d.salary_max is not null)
      and (l.category <> 'Jobs' or d.requested_min_salary is null or (d.salary_max is null or d.salary_max >= d.requested_min_salary))
      and (l.category <> 'Jobs' or d.requested_max_salary is null or (d.salary_min is null or d.salary_min <= d.requested_max_salary))
      and not (l.category = 'Jobs' and d.requested_min_salary is not null and d.requested_max_salary is not null and d.requested_max_salary < d.requested_min_salary)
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
      case when p_sort = 'price-low' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end asc nulls last,
      case when p_sort = 'price-high' and p_currency is not null and p_currency <> 'All' and f.category <> 'Jobs' then f.price end desc nulls last,
      case when p_sort = 'price-low' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end asc nulls last,
      case when p_sort = 'price-high' and f.category = 'Jobs'
        and ((p_currency is not null and p_currency <> 'All') or coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(
          case when coalesce(f.details->>'salaryMin','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMin')::numeric end,
          case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)?$' then (f.details->>'salaryMax')::numeric end
        ) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMin')::numeric end, case when coalesce(f.details->>'salaryMax','') ~ '^[0-9]+([.][0-9]+)? end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
 then (f.details->>'salaryMax')::numeric end) end asc nulls last,
      case when p_sort = 'price-high' and (f.category = 'Jobs' and coalesce(p_detail_filters->>'salaryCurrency','') <> '')
        then coalesce(nullif(f.details->>'salaryMin','')::numeric, nullif(f.details->>'salaryMax','')::numeric) end desc nulls last,
      f.created_at desc,
      f.id desc
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
    limit least(greatest(coalesce(p_limit, 24), 1), 100)
  )
  select page.listing, totals.total_count
  from (select pg_catalog.count(*)::bigint as total_count from filtered) totals
  left join page on true;
$function$;

revoke all on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.search_public_listings_v2(text,text,text,text,text,numeric,numeric,text,integer,integer,jsonb)
  to anon, authenticated;

commit;
