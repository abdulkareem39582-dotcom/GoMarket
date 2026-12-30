import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const experiment = await readFile(
  new URL("../scripts/ci/admin-audit-fk-compatible-trigger-experiment.sql", import.meta.url),
  "utf8",
);

test("candidate trigger permits only nested FK nullification and preserves audit fields", () => {
  assert.match(experiment, /pg_catalog\.pg_trigger_depth\(\) > 1/);
  assert.match(experiment, /new\.report_id is null/);
  assert.match(experiment, /new\.target_user_id is null/);
  assert.match(experiment, /new\.notes is not distinct from old\.notes/);
  assert.match(experiment, /security definer/i);
  assert.match(experiment, /not exists \(\s*select 1 from public\.user_reports/);
  assert.match(experiment, /not exists \(\s*select 1 from auth\.users/);
  assert.match(experiment, /old\.report_id is null or new\.report_id is not null or v_report_reference_removed/);
  assert.match(experiment, /old\.target_user_id is null or new\.target_user_id is not null or v_target_reference_removed/);
  assert.match(experiment, /Every cleared reference must independently point to a missing parent/);
  assert.match(experiment, /new\.action is not distinct from old\.action/);
  assert.match(experiment, /Admin audit logs are append-only/);
});

test("experiment proves direct audit UPDATE and DELETE remain denied", () => {
  assert.match(experiment, /Direct audit UPDATE unexpectedly succeeded/);
  assert.match(experiment, /Direct audit DELETE unexpectedly succeeded/);
  assert.match(experiment, /unrelated nested trigger unexpectedly nullified/);
  assert.match(experiment, /set report_id = null,\s+target_user_id = null/);
  assert.match(experiment, /missing report parent incorrectly authorized nullifying a live target-user reference/);
  assert.match(experiment, /set report_id = '91000000-0000-4000-8000-000000000099'/);
  assert.match(experiment, /v_unrelated_nested_blocked/);
  assert.match(experiment, /v_update_blocked/);
  assert.match(experiment, /v_delete_blocked/);
});

test("experiment verifies report and target-user deletion nullify only their FK references", () => {
  assert.match(experiment, /delete from public\.user_reports/);
  assert.match(experiment, /delete from auth\.users/);
  assert.match(experiment, /report_id is null/);
  assert.match(experiment, /target_user_id is null/);
  assert.match(experiment, /Report FK nullification did not preserve the immutable audit row/);
  assert.match(experiment, /Target-user FK nullification did not preserve the immutable audit row/);
});

test("candidate is isolated to a disposable transaction and always rolls back", () => {
  assert.match(experiment, /Disposable PostgreSQL CI experiment only/);
  assert.match(experiment, /begin;[\s\S]*rollback;/i);
  assert.match(experiment, /set local session_replication_role = replica/);
  assert.doesNotMatch(experiment, /commit;/i);
});

test("CI runs the candidate experiment after the known-conflict diagnostic", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const diagnostic = workflow.indexOf("Diagnose append-only audit foreign-key delete behavior");
  const experimentStep = workflow.indexOf("Experiment with FK-compatible immutable audit trigger");
  const photoAssertions = workflow.indexOf("Assert shared listing-photo guard contracts");
  assert.ok(diagnostic >= 0 && experimentStep > diagnostic && photoAssertions > experimentStep);
  assert.ok(workflow.includes("scripts/ci/admin-audit-fk-compatible-trigger-experiment.sql"));
});

test("forward migration uses the same independently checked FK-compatible audit guard", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
    "utf8",
  );
  const start = migration.lastIndexOf("create or replace function private.reject_admin_audit_mutation()");
  const end = migration.indexOf("$function$;", migration.indexOf("as $function$", start)) + "$function$;".length;
  assert.ok(start >= 0 && end > start, "forward migration must end with a complete audit mutation guard");
  const guard = migration.slice(start, end);
  assert.equal(
    (migration.match(/create or replace function private\\.reject_admin_audit_mutation\\(\\)/g) || []).length,
    2,
    "both consolidated definitions must be accounted for; the final definition is authoritative",
  );
  assert.match(guard, /security definer/i);
  assert.match(guard, /pg_catalog\.pg_trigger_depth\(\) > 1/);
  assert.match(guard, /v_report_reference_removed/);
  assert.match(guard, /v_target_reference_removed/);
  assert.match(guard, /old\.report_id is null or new\.report_id is not null or v_report_reference_removed/);
  assert.match(guard, /old\.target_user_id is null or new\.target_user_id is not null or v_target_reference_removed/);
  assert.match(guard, /Admin audit logs are append-only/);
});
