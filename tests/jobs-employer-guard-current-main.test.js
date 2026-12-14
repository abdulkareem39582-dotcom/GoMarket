import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateCategoryDetails } from "../src/lib/category-marketplace.js";

const migration = await readFile(
  new URL("../supabase/migrations/20261215113000_jobs_employer_attestation_guard_current_main.sql", import.meta.url),
  "utf8",
);

test("Jobs listing writes require a nonblank bounded company name and explicit employer attestation", () => {
  assert.match(migration, /new\.category = 'Jobs'/);
  assert.match(migration, /jsonb_typeof\(new\.details\) is distinct from 'object'/);
  assert.match(migration, /btrim\(coalesce\(new\.details->>'companyName', ''\)\)/);
  assert.match(migration, /length\([\s\S]*companyName[\s\S]*\) > 120/);
  assert.match(migration, /new\.details->>'employerConfirmed' is distinct from 'yes'/);
});

test("the guard runs on insert and category/details updates without client execute access", () => {
  assert.match(migration, /revoke all on function public\.require_jobs_employer_attestation\(\) from public, anon, authenticated/i);
  assert.ok(migration.includes("before insert or update of category, details"));
  assert.ok(migration.includes("on public.listings"));
  assert.match(migration, /execute function public\.require_jobs_employer_attestation\(\)/i);
  assert.match(migration, /set search_path = ''/i);
});

test("the Jobs form and validator enforce the same 120-character company-name limit", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /name="companyName"[^>]*maxLength=\{120\}/);
  assert.match(
    validateCategoryDetails("Jobs", { companyName: "A".repeat(121), employerConfirmed: "yes" }),
    /120 characters or fewer/i,
  );
});
