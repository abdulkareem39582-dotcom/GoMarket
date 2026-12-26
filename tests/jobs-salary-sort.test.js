import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219025924_sort_jobs_by_salary_range_endpoints.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ");

test("Jobs price-low sorting uses the minimum salary first", () => {
  const start = normalized.indexOf("case when p_sort = 'price-low' and f.category = 'Jobs'");
  const end = normalized.indexOf("end asc nulls last", start);
  const expression = normalized.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(expression.indexOf("salaryMin") < expression.indexOf("salaryMax"));
});

test("Jobs price-high sorting uses the maximum salary first", () => {
  const start = normalized.indexOf("case when p_sort = 'price-high' and f.category = 'Jobs'");
  const end = normalized.indexOf("end desc nulls last", start);
  const expression = normalized.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(expression.indexOf("salaryMax") < expression.indexOf("salaryMin"));
});
