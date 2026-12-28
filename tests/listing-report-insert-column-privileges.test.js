import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261228200000_restrict_listing_report_insert_columns.sql", import.meta.url),
  "utf8",
);
const reportForm = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("listing report creation is limited to reporter-supplied fields", () => {
  assert.match(normalized, /revoke insert on table public\.listing_reports from public, anon, authenticated/);
  assert.match(normalized, /grant insert \(reporter_id, listing_id, reason, details\) on table public\.listing_reports to authenticated/);
});

test("all legacy column-level INSERT grants are revoked before the allowlist is restored", () => {
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /table_name = 'listing_reports'/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /grantee in \('public', 'anon', 'authenticated'\)/);
  assert.match(normalized, /revoke insert \(%i\) on table public\.listing_reports/);
});

test("the report form submits only the approved fields", () => {
  const start = reportForm.indexOf('supabase.from("listing_reports").insert({');
  assert.ok(start >= 0, "listing report insert exists");
  const end = reportForm.indexOf("});", start);
  assert.ok(end > start, "listing report insert payload is closed");
  const payload = reportForm.slice(start, end);
  for (const field of ["listing_id", "reporter_id", "reason", "details"]) {
    assert.match(payload, new RegExp("\\b" + field + "\\s*(?=:|,)"), "missing report field " + field);
  }
  assert.doesNotMatch(payload, /\b(id|created_at|status)\s*:/);
});

test("migration delegates transaction control to Supabase and does not alter report rows or policies", () => {
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(normalized, /insert into public\.listing_reports|update public\.listing_reports|delete from public\.listing_reports|drop policy|create policy/);
});

test("listing report INSERT allowlist follows legacy column-grant cleanup", () => {
  const cleanupEnd = normalized.indexOf("$block$;");
  const reportGrant = normalized.indexOf("grant insert (reporter_id, listing_id, reason, details)");
  assert.ok(cleanupEnd >= 0 && reportGrant > cleanupEnd);
});
