import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Jobs listings require a company name and employer authorization on insert and update", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261216100000_jobs_employer_attestation_guard.sql", import.meta.url), "utf8");
  assert.match(sql, /new\.category = 'Jobs'/);
  assert.match(sql, /new\.details->>'companyName'/);
  assert.match(sql, /new\.details->>'employerConfirmed' is distinct from 'yes'/);
  assert.match(sql, /before insert or update of category, details on public\.listings/i);
  assert.match(sql, /set search_path = ''/i);
});

test("suspended and permanently banned accounts cannot activate listings", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261216101000_block_suspended_listing_activation.sql", import.meta.url), "utf8");
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /m\.status = 'permanently_banned'/);
  assert.match(sql, /m\.status = 'suspended' and m\.suspended_until > pg_catalog\.now\(\)/);
  assert.match(sql, /before insert or update of status, user_id on public\.listings/i);
});
