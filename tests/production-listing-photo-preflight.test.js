import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../scripts/preflight/production-listing-photo-guard-preflight.sql", import.meta.url),
  "utf8",
);

test("production photo-guard preflight checks exact listing, profile and Storage column types", () => {
  assert.match(source, /photo_urls' and data_type = 'ARRAY' and udt_name = '_text'/);
  assert.match(source, /details' and udt_name = 'jsonb'/);
  assert.match(source, /avatar_url' and udt_name = 'text'/);
  assert.match(source, /bucket_id' and udt_name = 'text'/);
  assert.match(source, /name' and udt_name = 'text'/);
});

test("preflight fails closed unless the expected legacy Storage DELETE policy is the only authenticated one", () => {
  assert.match(source, /Users delete photos in their own folder/);
  assert.match(source, /v_delete_policy_count <> 1 or v_legacy_policy_count <> 1/);
  assert.match(source, /p\.polcmd in \('d', '\*'\)/);
  assert.match(source, /policy_role\.role_oid = 0 or policy_role\.role_oid = v_authenticated_oid/);
});

test("preflight rejects unexpected existing guard schema and triggers", () => {
  assert.match(source, /to_regnamespace\('listing_photo_guard'\) is not null/);
  assert.match(source, /guard_listing_photo_reference_changes/);
  assert.match(source, /profiles_guard_avatar_photo_reference_changes/);
});

test("preflight verifies bucket, RLS and required helper dependencies", () => {
  assert.match(source, /id = 'listing-photos' and public is true/);
  assert.match(source, /relrowsecurity is true/);
  assert.match(source, /auth\.uid\(\)/);
  assert.match(source, /storage\.foldername\(text\)/);
  assert.match(source, /hashtextextended\(text,bigint\)/);
});

test("preflight inventory returns aggregate counts only and lists all relevant DELETE policies", () => {
  assert.match(source, /listing_photo_object_count/);
  assert.match(source, /listings_with_photo_urls_count/);
  assert.match(source, /profiles_with_listing_photo_avatar_count/);
  assert.match(source, /pg_catalog\.pg_get_expr\(p\.polqual, p\.polrelid\)/);
  assert.doesNotMatch(source, /select\s+(?:id|user_id|name|avatar_url|photo_urls)\s+from\s+(?:public\.|storage\.)/i);
});

test("preflight is read-only and contains no schema, policy, grant or data mutations", () => {
  assert.match(source, /READ-ONLY/);
  assert.doesNotMatch(source, /^\s*(?:create|alter|drop|grant|revoke|insert|update|delete|truncate|refresh|vacuum|call)\b/im);
  assert.doesNotMatch(source, /execute\s+format|execute\s+immediate/i);
});

test("CI runs the listing-photo preflight against a disposable legacy-policy fixture before migrations", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  );
  const fixture = await readFile(
    new URL("../scripts/ci/production-listing-photo-preflight-fixture.sql", import.meta.url),
    "utf8",
  );
  const push = workflow.slice(workflow.indexOf("push:"), workflow.indexOf("pull_request:"));
  const pullRequest = workflow.slice(
    workflow.indexOf("pull_request:"),
    workflow.indexOf("workflow_dispatch:"),
  );
  for (const section of [push, pullRequest]) {
    assert.ok(section.includes("scripts/ci/production-listing-photo-preflight-fixture.sql"));
    assert.ok(section.includes("scripts/preflight/production-listing-photo-guard-preflight.sql"));
    assert.ok(section.includes("tests/production-listing-photo-preflight.test.js"));
  }
  const fixtureStep = workflow.indexOf("- name: Seed disposable legacy listing-photo Storage policy for preflight");
  const preflightStep = workflow.indexOf("- name: Verify read-only production listing-photo baseline preflight");
  const migrationStep = workflow.indexOf("- name: Apply selected forward-only privilege migrations");
  assert.ok(fixtureStep >= 0 && preflightStep > fixtureStep && migrationStep > preflightStep);
  assert.match(fixture, /create table if not exists storage\.buckets/i);
  assert.match(fixture, /Users delete photos in their own folder/);
  assert.match(fixture, /values \\('listing-photos', 'listing-photos', true\\)/i);
  assert.match(fixture, /Disposable CI fixture only/);
  assert.doesNotMatch(fixture, /insert into storage\.objects/i);
});
