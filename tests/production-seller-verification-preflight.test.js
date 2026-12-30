import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../scripts/preflight/production-seller-verification-intake-preflight.sql", import.meta.url),
  "utf8",
);

test("seller verification preflight checks the legacy request and Storage INSERT policies", () => {
  assert.match(source, /public\.seller_verification_requests/);
  assert.match(source, /storage\.objects/);
  assert.match(source, /Users can submit own verification requests/);
  assert.match(source, /Users upload own seller verification documents/);
  assert.match(source, /has_table_privilege/);
  assert.match(source, /information_schema\.column_privileges/);
  assert.match(source, /v_request_policy_count <> 1 or v_storage_policy_count <> 1/);
});

test("seller verification preflight checks RLS and avoids reading private request data", () => {
  assert.match(source, /relrowsecurity is true/);
  assert.match(source, /pg_catalog\.pg_get_expr/);
  assert.doesNotMatch(source, /select\s+\*\s+from\s+public\.seller_verification_requests/i);
  assert.doesNotMatch(source, /document_path|user_id\s+as/i);
});

test("seller verification preflight is read-only", () => {
  assert.match(source, /READ-ONLY/);
  assert.doesNotMatch(source, /^\s*(?:create|alter|drop|grant|revoke|insert|update|delete|truncate|refresh|vacuum|call)\b/im);
  assert.doesNotMatch(source, /execute\s+format|execute\s+immediate/i);
});

test("disablement migration removes both browser intake paths without deleting records", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /revoke insert on table public\.seller_verification_requests/i);
  assert.match(migration, /revoke insert\s*\([\s\S]*?\)\s*on table public\.seller_verification_requests/i);
  assert.match(migration, /drop policy if exists "Users can submit own verification requests"/i);
  assert.match(migration, /drop policy if exists "Users upload own seller verification documents"/i);
  assert.doesNotMatch(migration, /delete\s+from|truncate\s+table|drop\s+table/i);
});

test("CI seeds only a disposable Storage policy and runs the preflight before migrations", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const fixture = await readFile(
    new URL("../scripts/ci/production-seller-verification-preflight-fixture.sql", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /scripts\/ci\/production-seller-verification-preflight-fixture\.sql/);
  assert.match(workflow, /scripts\/preflight\/production-seller-verification-intake-preflight\.sql/);
  const fixtureStep = workflow.indexOf("- name: Seed disposable legacy seller-verification Storage policy for preflight");
  const preflightStep = workflow.lastIndexOf("- name: Verify read-only production seller-verification intake preflight");
  const migrationStep = workflow.indexOf("- name: Apply selected forward-only privilege migrations");
  assert.ok(fixtureStep >= 0 && preflightStep > fixtureStep && migrationStep > preflightStep);
  assert.match(fixture, /Disposable CI fixture only/);
  assert.match(fixture, /Users upload own seller verification documents/);
  assert.doesNotMatch(fixture, /insert\s+into\s+storage\.objects|delete\s+from|truncate\s+table/i);
});
