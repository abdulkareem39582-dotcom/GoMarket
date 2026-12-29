import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const postflight = await readFile(
  new URL("../supabase/reconciliation-candidates/20261228_production_moderation_postflight.sql", import.meta.url),
  "utf8",
);

test("production moderation postflight is read-only and outside active migrations", () => {
  assert.match(postflight, /READ-ONLY POSTFLIGHT/);
  assert.match(postflight, /outside[\s\S]{0,100}supabase\/migrations/);
  assert.doesNotMatch(
    postflight,
    /^\s*(?:insert|update|delete|create|alter|drop|grant|revoke|truncate|begin|commit|rollback)\b/im,
  );
});

test("moderation postflight verifies all four RLS tables and least-privilege grants", () => {
  for (const name of [
    "user_moderation",
    "user_moderation_events",
    "user_moderation_listing_snapshots",
    "user_moderation_operation_locks",
  ]) assert.ok(postflight.includes(name));
  assert.match(postflight, /relrowsecurity/);
  assert.match(postflight, /current moderation state is admin-readable and not browser-writable/);
  assert.match(postflight, /has_table_privilege\('service_role',to_regclass\('public\.user_moderation'\),'SELECT'\)/);
  assert.match(postflight, /service_role SELECT\/writes=/);
  assert.match(postflight, /current moderation state has only one admin SELECT policy and no write policies/);
  assert.match(postflight, /moderation history SELECT policies are administrator-scoped/);
  assert.match(postflight, /moderation history has exactly one admin SELECT policy and no other policies/);
  assert.match(postflight, /operation lock table has no RLS policies/);
  assert.ok(postflight.includes("has_table_privilege('service_role'"), "postflight must check service-role grants");
  assert.match(postflight, /has_table_privilege\('authenticated'/);
  assert.match(postflight, /operation lock table is not exposed to browser roles/);
  assert.match(postflight, /moderation history and state have no API-role column-level write grants/);
  assert.ok(postflight.includes("information_schema.column_privileges"));
  assert.match(postflight, /current_event_id has the expected restrictive event-history foreign key/);
  assert.match(postflight, /successful moderation operation IDs have a valid partial unique index/);
  assert.match(postflight, /operation lock table has unique target and operation identifiers and recovery state/);
  assert.match(postflight, /to_regclass\('public\.user_moderation_operation_locks'\) is not null/);
});

test("moderation postflight verifies service-only RPC exposure and stale recovery gates", () => {
  for (const name of [
    "acquire_user_moderation_lock",
    "apply_user_moderation",
    "apply_user_moderation_unlocked",
    "begin_user_moderation_reconciliation",
    "finish_user_moderation_reconciliation",
    "list_user_moderation_operation_locks",
    "mark_user_moderation_reconciliation",
    "record_user_moderation_failure",
    "release_user_moderation_lock",
    "service_record_moderation_reconciliation_audit",
  ]) assert.ok(postflight.includes(name));
  assert.match(postflight, /has_function_privilege\('service_role'/);
  assert.match(postflight, /has_function_privilege\('anon'/);
  assert.match(postflight, /all expected moderation RPCs exist exactly once/);
  assert.match(postflight, /count\(p\.oid\) = 10 and count\(distinct e\.function_name\) = 10/);
  assert.match(postflight, /all moderation RPCs are SECURITY DEFINER with fixed search_path/);
  assert.match(postflight, /bool_and\(p\.prosecdef\)/);
  assert.match(postflight, /search_path=\"\"/);
  assert.match(postflight, /service RPCs are service-role-only and unlocked implementation is owner-only/);
  assert.match(postflight, /moderation history and state have no API-role column-level write grants/);
  assert.match(postflight, /operation lock table is not exposed to browser roles/);
  assert.match(postflight, /all moderation RPCs are owned by postgres/);
  assert.ok(postflight.includes("pg_catalog.pg_get_userbyid(p.proowner)='postgres'"));
  assert.match(postflight, /search_path=\"\"/);
  assert.match(postflight, /acquired_at <= pg_catalog\.now\(\) - interval ''180 seconds''/);
  assert.match(postflight, /updated_at <= pg_catalog\.now\(\) - interval ''180 seconds''/);
});

test("moderation postflight verifies history immutability, listing guard and report reasons", () => {
  for (const name of [
    "moderation_events_immutable",
    "moderation_snapshots_guard",
    "listings_block_suspended_activation",
    "listing_reports_reason_check",
    "listing activation guard fails fast on moderation lock contention",
    "harassment",
  ]) assert.ok(postflight.includes(name));
});

test("release notes preserve the live staging recovery and lock-order blockers", async () => {
  const doc = await readFile(
    new URL("../docs/release/production-moderation-forward-port-2026-12-28.md", import.meta.url),
    "utf8",
  );
  assert.match(doc, /21 of 25 checks passed; four known recovery, lock-order, and audit checks failed/);
  assert.match(doc, /does not reject a report whose/);
  assert.match(doc, /acquired_at/);
  assert.match(doc, /updated_at/);
  assert.match(doc, /pg_advisory_xact_lock/);
  assert.match(doc, /pg_try_advisory_xact_lock/);
  assert.match(doc, /not deployed/);
});

test("moderation postflight verifies audited and time-bounded chat evidence access", () => {
  assert.match(postflight, /conversation evidence SELECT requires a recent matching audit event/);
  assert.match(postflight, /message evidence SELECT requires a recent matching conversation audit event/);
  assert.match(postflight, /chat evidence audit RPC locks the report and rejects reports without conversations/);
  assert.match(postflight, /Admins can investigate reported conversations/);
  assert.match(postflight, /Admins can review reported chat evidence/);
  assert.match(postflight, /00:10:00/);
});
