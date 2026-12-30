import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const diagnostic = await readFile(
  new URL("../scripts/ci/admin-audit-append-only-fk-behavior.sql", import.meta.url),
  "utf8",
);
const baseline = await readFile(
  new URL("../supabase/production-schema-baseline.sql", import.meta.url),
  "utf8",
);
const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);

test("baseline SET NULL audit foreign keys overlap the append-only BEFORE UPDATE guard", () => {
  assert.match(baseline, /admin_audit_logs_report_id_fkey[\s\S]*?ON DELETE SET NULL/);
  assert.match(baseline, /admin_audit_logs_target_user_id_fkey[\s\S]*?ON DELETE SET NULL/);
  assert.match(migration, /create trigger admin_audit_logs_immutable[\s\S]*?before update or delete on public\.admin_audit_logs/i);
});

test("disposable diagnostic proves FK deletion preserves immutable audit rows", () => {
  assert.match(diagnostic, /delete from public\\.user_reports/);
  assert.match(diagnostic, /delete from auth\\.users/);
  assert.match(diagnostic, /request\\.jwt\\.claim\\.sub/);
  assert.match(diagnostic, /Report FK nullification did not preserve the immutable audit row/);
  assert.match(diagnostic, /Target-user FK nullification did not preserve the immutable audit row/);
  assert.match(diagnostic, /report_id is null/);
  assert.match(diagnostic, /target_user_id is null/);
  assert.doesNotMatch(diagnostic, /v_report_delete_blocked|v_target_delete_blocked/);
});

test("diagnostic creates only fixed synthetic identities and cleans up inside a disposable transaction", () => {
  assert.match(diagnostic, /ci-audit-admin@example\.invalid/);
  assert.match(diagnostic, /ci-audit-reporter@example\.invalid/);
  assert.match(diagnostic, /ci-audit-target@example\.invalid/);
  assert.match(diagnostic, /begin;[\s\S]*commit;/i);
  assert.match(diagnostic, /set local session_replication_role = replica/);
  assert.match(diagnostic, /delete from private\.report_rate_limit_events/);
  assert.match(diagnostic, /Disposable CI only/);
});

test("CI runs the diagnostic after applying the audit hardening migration", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const step = workflow.indexOf("Diagnose append-only audit foreign-key delete behavior");
  const migration = workflow.indexOf("Apply selected forward-only privilege migrations");
  const auditAssertion = workflow.indexOf("Assert administrator writes use audited RPCs only");
  assert.ok(migration >= 0 && auditAssertion > migration && step > auditAssertion);
  assert.ok(workflow.includes("scripts/ci/admin-audit-append-only-fk-behavior.sql"));
});
