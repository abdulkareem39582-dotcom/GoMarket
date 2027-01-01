import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227150000_add_report_rate_limits.sql", import.meta.url),
  "utf8",
);

test("report rate limit is private, RLS-enabled and inaccessible to API roles", () => {
  assert.match(migration, /create table if not exists private\.report_rate_limit_events/);
  assert.match(migration, /id bigint generated always as identity primary key/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on table private\.report_rate_limit_events from public, anon, authenticated, service_role/);
  assert.match(migration, /references auth\.users\(id\) on delete cascade/);
  assert.match(migration, /report_kind in \('listing', 'user'\)/);
});

test("one serialized per-user budget covers listing and user reports", () => {
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /actor::text \|\| ':report'/);
  assert.match(migration, /recent_count >= 10/);
  assert.match(migration, /interval '1 hour'/);
  assert.match(migration, /interval '24 hours'/);
  assert.match(migration, /new\.reporter_id is distinct from actor/);
  assert.match(migration, /tg_table_name = 'listing_reports' then 'listing'/);
});

test("both report tables enforce the same trigger before insert", () => {
  for (const table of ["listing_reports", "user_reports"]) {
    assert.match(
      migration,
      new RegExp("before insert on public[.]" + table)
    );
  }
  assert.equal((migration.match(/execute function private\.enforce_report_rate_limit\(\)/g) || []).length, 2);
});

test("the trigger function is privileged only for its internal trigger use", () => {
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /alter function private\.enforce_report_rate_limit\(\) owner to postgres/);
  assert.match(migration, /revoke all on function private\.enforce_report_rate_limit\(\) from public, anon, authenticated, service_role/);
});

test("migration is forward-only and does not modify existing report rows", () => {
  assert.doesNotMatch(migration, /^\s*(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.(listing_reports|user_reports)/i);
  assert.doesNotMatch(migration, /truncate\s+/i);
});


test("PostgreSQL smoke verifies one shared budget across listing and user reports", async () => {
  const behavior = await readFile(
    new URL("../scripts/ci/report-rate-limit-behavior-assertions.sql", import.meta.url),
    "utf8",
  );
  assert.match(behavior, /for i in 1\.\.10 loop/);
  assert.match(behavior, /insert into public\.listing_reports/);
  assert.match(behavior, /insert into public\.user_reports/);
  assert.match(behavior, /when sqlstate 'P0001'/);
  assert.match(behavior, /shared hourly budget did not block a user report/);
  assert.match(behavior, /delete from auth\.users/);
});
