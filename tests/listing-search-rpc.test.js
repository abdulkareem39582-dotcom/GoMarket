import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261213020000_search_public_listings.sql", import.meta.url),
  "utf8",
);

test("public search RPC is SECURITY INVOKER with a fixed empty search path", () => {
  assert.match(migration, /returns table \(listing jsonb, total_count bigint\)/i);
  assert.match(migration, /language sql\s+stable\s+security invoker\s+set search_path = ''/i);
  assert.match(migration, /from public\.listings l/);
  assert.match(migration, /l\.status = 'active'/);
  assert.match(migration, /l\.expires_at is null or l\.expires_at > pg_catalog\.now\(\)/);
});

test("search tokenization uses bound parameters and literal text matching, not dynamic SQL", () => {
  assert.match(migration, /regexp_split_to_table\(n\.normalized_query/);
  assert.match(migration, /strpos\(searchable\.searchable_text, t\.token\) = 0/);
  assert.match(migration, /n\.compact_query/);
  assert.doesNotMatch(migration, /execute\s+format|\|\|\s*p_search/i);
  assert.match(migration, /pg_catalog\.left\(coalesce\(p_search, ''\), 256\)/);
});

test("search RPC applies category, city, condition, currency, price and stable ordering before pagination", () => {
  for (const fragment of [
    "p_category is null or p_category = 'All' or l.category = p_category",
    "p_city is null or p_city = 'All'",
    "p_condition is null or p_condition = 'All' or l.condition = p_condition",
    "p_currency is null or p_currency = 'All' or l.currency = p_currency",
    "l.price >= p_min_price",
    "l.price <= p_max_price",
    "job_salary.salary_max >= p_min_price",
    "job_salary.salary_min <= p_max_price",
    "f.created_at desc",
    "f.id desc",
    "offset least(greatest(coalesce(p_offset, 0), 0), 100000)",
    "limit least(greatest(coalesce(p_limit, 24), 1), 100)"
  ]) assert.ok(migration.toLowerCase().includes(fragment.toLowerCase()), `missing RPC contract: ${fragment}`);
});

test("job global price filters use overlapping salary ranges and reject invalid salary data", () => {
  assert.match(migration, /details->>'salaryMin'/);
  assert.match(migration, /details->>'salaryMax'/);
  assert.match(migration, /job_salary\.salary_invalid/);
  assert.match(migration, /salary_max is null or job_salary\.salary_max >= p_min_price/);
  assert.match(migration, /salary_min is null or job_salary\.salary_min <= p_max_price/);
});

test("search RPC returns an exact total even when the requested page is empty", () => {
  assert.match(migration, /select page\.listing, totals\.total_count[\s\S]*left join page on true/i);
});

test("search RPC execution is explicitly granted only to public listing roles", () => {
  assert.match(migration, /revoke all on function public\.search_public_listings[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.search_public_listings[\s\S]*to anon, authenticated/i);
});
