import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227180000_require_jobs_employer_attestation.sql", import.meta.url),
  "utf8",
);

test("Jobs listings require a non-empty bounded company name", () => {
  assert.match(migration, /new\.category = 'Jobs'/);
  assert.match(migration, /jsonb_typeof\(new\.details\) is distinct from 'object'/);
  assert.match(migration, /length\(pg_catalog\.btrim\(coalesce\(new\.details->>'companyName', ''\)\)\) = 0/);
  assert.match(migration, /length\(pg_catalog\.btrim\(coalesce\(new\.details->>'companyName', ''\)\)\) > 120/);
});

test("Jobs listings require an explicit employer authorization confirmation", () => {
  assert.match(migration, /new\.details->>'employerConfirmed' is distinct from 'yes'/);
  assert.match(migration, /Jobs listings require a company name and employer authorization confirmation/);
});

test("the guard runs on inserts and updates to category or details", () => {
  assert.match(migration, /before insert or update of category, details on public\.listings/);
  assert.match(migration, /execute function public\.require_jobs_employer_attestation\(\)/);
});

test("the trigger function is owned by postgres and not directly executable by browser roles", () => {
  assert.match(migration, /alter function public\.require_jobs_employer_attestation\(\) owner to postgres/);
  assert.match(migration, /revoke all on function public\.require_jobs_employer_attestation\(\)\s+from public, anon, authenticated/);
  assert.match(migration, /set search_path = ''/);
});

test("the migration delegates transaction control to Supabase and does not change existing listing rows", () => {
  assert.doesNotMatch(migration, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(migration, /update\s+public\.listings/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.listings/i);
});

test("the Jobs form collects the same company and authorization fields enforced by SQL", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /name="companyName"[^>]*required/);
  assert.match(app, /categoryDetails\.employerConfirmed === "yes"/);
  assert.match(app, /required checked=\{categoryDetails\.employerConfirmed === "yes"\}/);
  assert.match(app, /employerConfirmed: event\.target\.checked \? "yes" : ""/);
});
