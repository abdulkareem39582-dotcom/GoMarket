import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261214181501_jobs_employer_attestation_guard.sql", import.meta.url),
  "utf8"
);

test("Jobs employer attestation is enforced by a listings write trigger", () => {
  assert.match(migration, /before insert or update of category, details/i);
  assert.match(migration, /new\.category = 'Jobs'/);
  assert.match(migration, /new\.details->>'employerConfirmed' is distinct from 'yes'/i);
  assert.match(migration, /companyName/);
  assert.match(migration, /length\(.*120/s);
  assert.match(migration, /errcode = '23514'/i);
});

test("employer attestation trigger does not apply to non-Jobs categories", () => {
  assert.match(migration, /if new\.category = 'Jobs' then[\s\S]*?end if;/i);
});
