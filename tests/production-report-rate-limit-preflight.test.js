import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../scripts/preflight/production-report-rate-limit-preflight.sql", import.meta.url),
  "utf8",
);

test("report preflight verifies both report tables and UUID reporter ownership columns", () => {
  assert.match(source, /public\.listing_reports/);
  assert.match(source, /public\.user_reports/);
  assert.match(source, /reporter_id/);
  assert.match(source, /distinct from 'uuid'/);
});

test("report preflight fails closed on partial table, function, trigger or cron rollout", () => {
  assert.match(source, /private\.report_rate_limit_events/);
  assert.match(source, /private\.enforce_report_rate_limit\(\)/);
  assert.match(source, /enforce_report_rate_limit/);
  assert.match(source, /gomarket-clean-report-rate-limit-events/);
  assert.match(source, /v_existing_trigger_count <> 0/);
  assert.match(source, /v_report_cleanup_jobs <> 0/);
});

test("report preflight checks Auth/advisory-lock dependencies and cron catalog", () => {
  assert.match(source, /cron\.job/);
  assert.match(source, /auth\.uid\(\)/);
  assert.match(source, /hashtextextended\(text,bigint\)/);
  assert.match(source, /pg_advisory_xact_lock\(bigint\)/);
});

test("report preflight emits aggregate counts and existing trigger/cron inventories only", () => {
  assert.match(source, /listing_report_count/);
  assert.match(source, /user_report_count/);
  assert.match(source, /rate_related_cron_job_count/);
  assert.match(source, /pg_catalog\.pg_get_triggerdef/);
  assert.doesNotMatch(source, /select\s+(?:reporter_id|listing_id|reason|details)\s+from\s+public\./i);
});

test("report preflight is read-only", () => {
  assert.match(source, /READ-ONLY/);
  assert.doesNotMatch(source, /^\s*(?:create|alter|drop|grant|revoke|insert|update|delete|truncate|refresh|vacuum|call)\b/im);
  assert.doesNotMatch(source, /cron\.schedule\s*\(/i);
});

test("CI runs the report rate-limit preflight before applying forward migrations", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const push = workflow.slice(workflow.indexOf("push:"), workflow.indexOf("pull_request:"));
  const pullRequest = workflow.slice(
    workflow.indexOf("pull_request:"),
    workflow.indexOf("workflow_dispatch:"),
  );
  for (const section of [push, pullRequest]) {
    assert.ok(section.includes("scripts/preflight/production-report-rate-limit-preflight.sql"));
    assert.ok(section.includes("tests/production-report-rate-limit-preflight.test.js"));
  }
  const cronShim = workflow.indexOf("Prepare disposable pg_cron compatibility layer for preflight");
  const preflight = workflow.indexOf("Verify read-only production report rate-limit preflight");
  const migrations = workflow.indexOf("Apply selected forward-only privilege migrations");
  assert.ok(cronShim >= 0 && preflight > cronShim && migrations > preflight);
});
