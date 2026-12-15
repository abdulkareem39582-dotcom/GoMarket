import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215200000_report_rate_limits.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

test("report events are private and unavailable to browser roles", () => {
  assert.match(normalized, /create table if not exists private\\.report_rate_limit_events/);
  assert.match(normalized, /alter table private\\.report_rate_limit_events enable row level security/);
  assert.match(normalized, /revoke all on table private\\.report_rate_limit_events from public, anon, authenticated/);
});

test("report rate limiting is server-side, serialized, and tied to the authenticated reporter", () => {
  assert.match(normalized, /security definer/);
  assert.match(normalized, /set search_path = pg_catalog, public, private/);
  assert.match(normalized, /actor uuid := auth\\.uid\\(\\)/);
  assert.match(normalized, /new\\.reporter_id is distinct from actor/);
  assert.match(normalized, /pg_advisory_xact_lock/);
  assert.match(normalized, /recent_count >= 10/);
});

test("both listing and user reports use the same per-user hourly limit", () => {
  assert.match(normalized, /before insert on public\\.listing_reports/);
  assert.match(normalized, /before insert on public\\.user_reports/);
  assert.match(normalized, /occurred_at > now\\(\\) - interval '1 hour'/);
  assert.match(normalized, /occurred_at < now\\(\\) - interval '24 hours'/);
});

test("the trigger function cannot be called directly by browser roles", () => {
  assert.match(normalized, /revoke all on function private\\.enforce_report_rate_limit\\(\\) from public, anon, authenticated/);
});
