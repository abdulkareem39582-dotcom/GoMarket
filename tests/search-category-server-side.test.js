import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261214173025_search_category_jobs_and_bathrooms.sql", import.meta.url),
  "utf8",
);
const relevanceMigration = await readFile(
  new URL("../supabase/migrations/20261215191500_rank_public_listing_search_before_pagination.sql", import.meta.url),
  "utf8",
);
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("versioned search RPC receives category filters and refreshes when they change", () => {
  assert.match(app, /supabase\.rpc\("search_public_listings_v2"/);
  assert.match(app, /p_detail_filters:\s*detailFilters\s*\|\|\s*\{\}/);
  assert.match(app, /\[[^\]]*debouncedSearch[^\]]*selectedCategory[^\]]*detailFilters[^\]]*\]\);/);
});

test("category-specific filters are applied inside the database query before pagination", () => {
  for (const key of [
    "listingType", "propertyType", "bedrooms", "bathrooms", "furnishing", "rentalPeriod", "minArea", "maxArea", "district",
    "vehicleType", "make", "minYear", "maxYear", "fuelType", "transmission",
    "customsStatus", "steeringWheel", "employmentType", "workMode", "experience",
    "salaryCurrency", "salaryPeriod", "workSchedule", "minSalary", "maxSalary",
  ]) assert.ok(migration.includes("p_detail_filters->>'" + key + "'"), "missing server filter: " + key);
  assert.match(migration, /from \(select pg_catalog\.count\(\*\)::bigint as total_count from filtered\) totals/i);
  assert.match(migration, /offset least\(greatest\(coalesce\(p_offset, 0\), 0\), 100000\)/i);
});

test("job salary sorting uses salary ranges rather than the generic listing price", () => {
  assert.match(migration, /f\.category = 'Jobs'[\s\S]*salaryMin/);
  assert.match(migration, /salaryMax/);
  assert.match(migration, /salary_invalid/);
  assert.match(migration, /nullif\(p_detail_filters->>'salaryCurrency','All'\)/);
  assert.match(migration, /not d\.salary_invalid/);
  assert.match(migration, /p_sort = 'price-low'[\s\S]*asc nulls last/i);
  assert.match(migration, /p_sort = 'price-high'[\s\S]*desc nulls last/i);
});

test("versioned RPC preserves the original search function and has explicit grants", () => {
  assert.match(migration, /create or replace function public\.search_public_listings_v2/i);
  assert.match(migration, /revoke all on function public\.search_public_listings_v2/i);
  assert.match(migration, /grant execute on function public\.search_public_listings_v2[\s\S]*to anon, authenticated/i);
});

test("invalid numeric category filters do not silently bypass server-side filtering", () => {
  assert.match(relevanceMigration, /coalesce\\(p_detail_filters->>'minArea', ''\\) = '' or d\\.min_area is not null/i);
  assert.match(relevanceMigration, /d\\.min_area <= d\\.max_area/i);
  assert.match(relevanceMigration, /d\\.min_year <= d\\.max_year/i);
  assert.match(relevanceMigration, /coalesce\\(p_detail_filters->>'minSalary', ''\\) = '' or d\\.requested_min_salary is not null/i);
  assert.match(relevanceMigration, /coalesce\(p_detail_filters->>'minArea', ''\) = '' or d\.min_area is not null/i);
  assert.match(relevanceMigration, /d\.min_area <= d\.max_area/i);
  assert.match(relevanceMigration, /d\.min_year <= d\.max_year/i);
  assert.match(relevanceMigration, /coalesce\(p_detail_filters->>'minSalary', ''\) = '' or d\.requested_min_salary is not null/i);
  assert.match(relevanceMigration, /coalesce\(p_detail_filters->>'maxSalary', ''\) = '' or d\.requested_max_salary is not null/i);
});

test("keyword relevance is ranked by the database before pagination", () => {
  assert.match(relevanceMigration, /as search_rank/i);
  assert.match(relevanceMigration, /pg_catalog\\.to_jsonb\\(f\\) - 'search_rank'/i);
  assert.match(relevanceMigration, /p_sort = 'newest' and f\.search_rank > 0 then f\.search_rank end desc/i);
  assert.match(relevanceMigration, /pg_catalog\.lower\(coalesce\(l\.title, ''\)\) = pg_catalog\.lower\(n\.query_text\)/i);
  assert.match(app, /supabase\.rpc\("search_public_listings_v2"/);
  assert.doesNotMatch(app, /getListingSearchScore/);
});
test("Jobs schedule and salary-period filters are applied server-side", () => {
  assert.match(migration, /p_detail_filters->>'workSchedule'[\s\S]*l\.details->>'workSchedule'/);
  assert.match(migration, /p_detail_filters->>'salaryPeriod'[\s\S]*l\.details->>'salaryPeriod'/);
  assert.match(migration, /workSchedule/);
  assert.match(migration, /salaryPeriod/);
});

test("search migration is a single complete SQL transaction", () => {
  assert.equal((migration.match(/\$function\$/g) || []).length, 2);
  assert.equal((migration.match(/^commit;\s*$/gm) || []).length, 1);
  assert.ok(migration.includes("case when coalesce(l.details->>'bedrooms', '') ~ '^[0-9]{1,4}$' then (l.details->>'bedrooms')::integer end as bedroom_count"));
  assert.ok(migration.includes("case when coalesce(l.details->>'bathrooms', '') ~ '^[0-9]{1,4}$' then (l.details->>'bathrooms')::integer end as bathroom_count"));
  assert.ok(migration.trimEnd().endsWith("commit;"));
});

test("changing category detail filters reloads the server-side listing results", () => {
  assert.match(
    app,
    /requestListingPage\(0, false, requestId\);[\s\S]*?\}, \[[^\]]*detailFilters[^\]]*\]\);/,
    "detailFilters must be a dependency of the effect that reloads the first listing page"
  );
});
