import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227080000_restore_shared_report_rate_limit.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("report rate-limit ledger is private and inaccessible to browser roles", () => {
  assert.ok(normalized.includes("create table if not exists private.report_rate_limit_events"));
  assert.ok(normalized.includes("generated always as identity"));
  assert.ok(normalized.includes("references auth.users(id) on delete cascade"));
  assert.ok(normalized.includes("alter table private.report_rate_limit_events enable row level security"));
  assert.ok(normalized.includes("revoke all on private.report_rate_limit_events from public, anon, authenticated, service_role"));
});

test("one serialized limit is shared across listing and user reports", () => {
  assert.ok(normalized.includes("pg_catalog.pg_advisory_xact_lock"));
  assert.ok(normalized.includes("actor::text || ':report'"));
  assert.ok(normalized.includes("occurred_at > pg_catalog.now() - interval '1 hour'"));
  assert.ok(normalized.includes("recent_count >= 10"));
  assert.ok(normalized.includes("occurred_at < pg_catalog.now() - interval '24 hours'"));
  assert.ok(normalized.includes("new.reporter_id is distinct from actor"));
  assert.ok(normalized.includes("when tg_table_name = 'listing_reports' then 'listing'"));
});

test("both report tables enforce the shared trigger and direct function execution is revoked", () => {
  assert.ok(normalized.includes("revoke all on function private.enforce_report_rate_limit() from public, anon, authenticated, service_role"));
  assert.ok(normalized.includes("before insert on public.listing_reports"));
  assert.ok(normalized.includes("before insert on public.user_reports"));
  assert.equal((normalized.match(/execute function private\.enforce_report_rate_limit\(\)/g) || []).length, 2);
});
