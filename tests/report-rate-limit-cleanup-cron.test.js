import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227190000_schedule_report_rate_limit_cleanup.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

test("report rate-limit event retention uses the existing named staging cron job", () => {
  assert.match(normalized, /cron\.schedule\(/);
  assert.match(normalized, /'gomarket-clean-report-rate-limit-events'/);
  assert.match(normalized, /'17 3 \* \* \*'/);
  assert.match(normalized, /delete from private\.report_rate_limit_events/);
  assert.match(normalized, /occurred_at < now\(\) - interval '2 days'/);
});

test("cron scheduling is transactional and does not mutate report records directly", () => {
  assert.match(normalized, /^-- keep report rate-limit telemetry/m);
  assert.match(normalized, /begin;/);
  assert.match(normalized, /commit;/);
  assert.doesNotMatch(normalized, /delete from public\.(listing_reports|user_reports)/);
  assert.doesNotMatch(normalized, /truncate|drop table/i);
});
