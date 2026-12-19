import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219033000_cleanup_report_rate_limit_events.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("report rate-limit events receive a bounded scheduled cleanup", () => {
  assert.ok(normalized.includes("gomarket-clean-report-rate-limit-events"));
  assert.ok(normalized.includes("'17 3 * * *'"));
  assert.ok(normalized.includes("delete from private.report_rate_limit_events"));
  assert.ok(normalized.includes("occurred_at < now() - interval '2 days'"));
});

test("report cleanup replaces its named cron job instead of creating duplicates", () => {
  assert.ok(normalized.includes("from cron.job"));
  assert.ok(normalized.includes("where jobname = 'gomarket-clean-report-rate-limit-events'"));
  assert.ok(normalized.includes("cron.unschedule(existing_job_id)"));
  assert.ok(normalized.includes("cron.schedule("));
});

test("cleanup retains enough history for the report rate-limit window", () => {
  assert.ok(normalized.includes("interval '2 days'"));
  assert.ok(normalized.includes("interval '24 hours'"));
});
