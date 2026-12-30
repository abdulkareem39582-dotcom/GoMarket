import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../scripts/preflight/production-admin-audit-boundary-preflight.sql", import.meta.url),
  "utf8",
);

test("admin audit preflight checks the recorded production table and column write grants", () => {
  assert.match(source, /has_table_privilege\('authenticated', 'public\.admin_audit_logs', 'SELECT'\)/);
  assert.match(source, /'INSERT'\)[\s\S]*?'UPDATE'\)[\s\S]*?'DELETE'\)/);
  assert.match(source, /'MAINTAIN'\)/);
  assert.match(source, /information_schema\.column_privileges/);
  assert.match(source, /v_insert_column_grants = 0 or v_update_column_grants = 0/);
});

test("admin audit preflight checks the direct INSERT policy and missing append-only guard", () => {
  assert.match(source, /Admins can create moderation audit logs/);
  assert.match(source, /p\.polcmd in \('a', '\*'\)/);
  assert.match(source, /admin_audit_logs_immutable/);
  assert.match(source, /private\.reject_admin_audit_mutation\(\)/);
});

test("admin audit preflight verifies RLS and emits policy/grant/trigger inventories only", () => {
  assert.match(source, /relrowsecurity is true/);
  assert.match(source, /role_table_grants/);
  assert.match(source, /column_privileges/);
  assert.match(source, /pg_catalog\.pg_get_expr/);
  assert.match(source, /pg_catalog\.pg_get_triggerdef/);
  assert.match(source, /pg_catalog\.pg_get_constraintdef/);
  assert.match(source, /pg_constraint/);
  assert.doesNotMatch(source, /select\s+\*\s+from\s+public\.admin_audit_logs/i);
});

test("admin audit preflight is read-only", () => {
  assert.match(source, /READ-ONLY/);
  assert.doesNotMatch(source, /^\s*(?:create|alter|drop|grant|revoke|insert|update|delete|truncate|refresh|vacuum|call)\b/im);
  assert.doesNotMatch(source, /execute\s+format|execute\s+immediate/i);
});

test("CI executes the admin-audit preflight on the disposable production baseline before migrations", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const fixture = await readFile(
    new URL("../scripts/ci/production-admin-audit-preflight-fixture.sql", import.meta.url),
    "utf8",
  );
  const push = workflow.slice(workflow.indexOf("push:"), workflow.indexOf("pull_request:"));
  const pullRequest = workflow.slice(
    workflow.indexOf("pull_request:"),
    workflow.indexOf("workflow_dispatch:"),
  );
  for (const section of [push, pullRequest]) {
    assert.ok(section.includes("scripts/ci/production-admin-audit-preflight-fixture.sql"));
    assert.ok(section.includes("scripts/preflight/production-admin-audit-boundary-preflight.sql"));
    assert.ok(section.includes("tests/production-admin-audit-preflight.test.js"));
  }
  const fixtureStep = workflow.indexOf("- name: Seed disposable legacy admin-audit column grants for preflight");
  const preflightStep = workflow.indexOf("- name: Verify read-only production admin-audit baseline preflight");
  const migrationStep = workflow.indexOf("- name: Apply selected forward-only privilege migrations");
  assert.ok(fixtureStep >= 0 && preflightStep > fixtureStep && migrationStep > preflightStep);
  assert.match(fixture, /grant insert \(action\).*authenticated/i);
  assert.match(fixture, /grant update \(notes\).*authenticated/i);
  assert.match(fixture, /Disposable CI fixture only/);
  assert.doesNotMatch(fixture, /drop\s+table|truncate|delete\s+from/i);
});

test("admin audit migration revokes all browser table privileges beyond SELECT", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /revoke insert, update, delete, truncate, references, trigger, maintain\s+on table public\.admin_audit_logs\s+from public, anon, authenticated/i);
  assert.match(migration, /grant select on table public\.admin_audit_logs to authenticated/i);
  assert.match(migration, /drop policy if exists "Admins can create moderation audit logs"/);
});

test("admin audit preflight checks broad chat-evidence policies and absence of the audited RPC", () => {
  assert.match(source, /public\.conversations/);
  assert.match(source, /public\.messages/);
  assert.match(source, /Admins can investigate reported conversations/);
  assert.match(source, /Admins can review reported chat evidence/);
  assert.match(source, /v_conversation_policy_count <> 1 or v_message_policy_count <> 1/);
  assert.match(source, /admin_record_report_evidence_view/);
  assert.match(source, /v_evidence_rpc_count <> 0/);
  assert.match(source, /pg_get_function_identity_arguments/);
});
