import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const jobs = await readFile(
  new URL("../supabase/migrations/20261227140000_restore_jobs_employer_attestation.sql", import.meta.url),
  "utf8",
);
const suspended = await readFile(
  new URL("../supabase/migrations/20261227141000_restore_suspended_listing_activation_guard.sql", import.meta.url),
  "utf8",
);
const moderation = await readFile(
  new URL("../supabase/migrations/20261227142000_restore_audited_admin_listing_moderation.sql", import.meta.url),
  "utf8",
);
const normalize = (sql) => sql.replace(/\s+/g, " ").toLowerCase();

test("Jobs listings require a company name and explicit employer authorization", () => {
  const sql = normalize(jobs);
  assert.ok(sql.includes("new.category = 'jobs'"));
  assert.ok(sql.includes("new.details->>'companyname'"));
  assert.ok(sql.includes("new.details->>'employerconfirmed' is distinct from 'yes'"));
  assert.ok(sql.includes("before insert or update of category, details on public.listings"));
  assert.ok(sql.includes("revoke all on function public.require_jobs_employer_attestation() from public, anon, authenticated"));
});

test("restricted accounts cannot publish active listings", () => {
  const sql = normalize(suspended);
  assert.ok(sql.includes("new.status = 'active'"));
  assert.ok(sql.includes("m.status = 'permanently_banned'"));
  assert.ok(sql.includes("m.status = 'suspended'"));
  assert.ok(sql.includes("m.suspended_until > pg_catalog.now()"));
  assert.ok(sql.includes("pg_catalog.pg_advisory_xact_lock"));
  assert.ok(sql.includes("before insert or update of status, user_id on public.listings"));
});

test("admin listing moderation is reportable and cannot bypass the audited RPC", () => {
  const sql = normalize(moderation);
  assert.ok(sql.includes('drop policy if exists "admins can moderate listings" on public.listings'));
  assert.ok(sql.includes("create or replace function public.admin_moderate_listing(p_listing_id uuid, p_status text)"));
  assert.ok(sql.includes("security definer"));
  assert.ok(sql.includes("set search_path = ''"));
  assert.ok(sql.includes("from public.admin_users a where a.user_id = v_admin_id"));
  assert.ok(sql.includes("for update"));
  assert.ok(sql.includes("v_listing.expires_at <= pg_catalog.now()"));
  assert.ok(sql.includes("'_moderationhidden'"));
  assert.ok(sql.includes("'listing_hidden'"));
  assert.ok(sql.includes("'listing_restored'"));
  assert.ok(sql.includes("revoke all on function public.admin_moderate_listing(uuid, text) from public, anon, service_role"));
  assert.ok(sql.includes("grant execute on function public.admin_moderate_listing(uuid, text) to authenticated"));
});
