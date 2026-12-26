import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261226060000_restrict_user_report_write_privileges.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("user reports expose only reporter-supplied INSERT fields to authenticated clients", () => {
  assert.match(normalized, /revoke insert, update, delete[\s\S]*?from public, anon, authenticated/);
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes("grant insert (reporter_id, reported_user_id, conversation_id, reason, message_id)"));
  assert.doesNotMatch(normalized, /grant insert \([^)]*(?:\bid\b|created_at|status)[^)]*\)/);
});

test("user reports retain reads but browser clients cannot moderate or delete reports", () => {
  assert.ok(normalized.includes("revoke insert, update, delete"));
  assert.ok(!normalized.includes("revoke select"));
  assert.ok(normalized.includes("report ids, -- timestamps and moderation status retain their database defaults"));
});

test("the migration removes legacy column-level INSERT and UPDATE grants", () => {
  assert.ok(normalized.includes("for v_grant in"));
  assert.ok(normalized.includes("column_name, grantee, privilege_type"));
  assert.ok(normalized.includes("revoke %s (%i) on table public.user_reports"));
});
