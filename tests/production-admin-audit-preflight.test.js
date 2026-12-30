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
  assert.doesNotMatch(source, /select\s+\*\s+from\s+public\.admin_audit_logs/i);
});

test("admin audit preflight is read-only", () => {
  assert.match(source, /READ-ONLY/);
  assert.doesNotMatch(source, /^\s*(?:create|alter|drop|grant|revoke|insert|update|delete|truncate|refresh|vacuum|call)\b/im);
  assert.doesNotMatch(source, /execute\s+format|execute\s+immediate/i);
});
