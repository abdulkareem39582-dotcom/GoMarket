import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261229230000_sort_job_listings_by_salary.sql", import.meta.url),
  "utf8",
);
const categoryMarketplace = await readFile(
  new URL("../src/lib/category-marketplace.js", import.meta.url),
  "utf8",
);

test("database pagination sorts job listings by the same comparable salary as the UI", () => {
  assert.match(categoryMarketplace, /item\.category === "Jobs"[\s\S]*?salaryMin[\s\S]*?salaryMax/);
  assert.match(migration, /when l\.category = 'Jobs' then coalesce\(job_salary\.salary_min, job_salary\.salary_max, 0\)/);
  assert.match(migration, /then f\.comparable_price end asc nulls last/);
  assert.match(migration, /then f\.comparable_price end desc nulls last/);
});

test("salary sort helper fields are excluded from public listing JSON", () => {
  assert.match(migration, /to_jsonb\(f\) - 'search_rank' - 'comparable_price'/);
  assert.doesNotMatch(migration, /then f\.price end asc nulls last/);
  assert.doesNotMatch(migration, /then f\.price end desc nulls last/);
});

test("salary pagination retains stable timestamp and ID tie breakers", () => {
  assert.match(migration, /f\.created_at desc,\s*f\.id desc/);
});
