import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const preflight = await readFile(
  new URL("../supabase/reconciliation-candidates/20261228_production_moderation_baseline_preflight.sql", import.meta.url),
  "utf8",
);

test("production moderation preflight is read-only and stays outside active migrations", () => {
  assert.match(preflight, /READ-ONLY PREFLIGHT/);
  assert.match(preflight, /outside supabase\/migrations/);
  assert.doesNotMatch(
    preflight,
    /^\s*(?:insert|update|delete|create|alter|drop|grant|revoke|truncate|begin|commit|rollback)\b/im,
  );
});

test("production moderation preflight checks the known legacy schema and missing RPC foundation", () => {
  for (const expected of [
    "public.user_moderation",
    "current_event_id",
    "user_moderation_status_check",
    "user_moderation_expiry_check",
    "public.user_moderation_events",
    "public.user_moderation_listing_snapshots",
    "public.user_moderation_operation_locks",
    "public.apply_user_moderation",
    "public.acquire_user_moderation_lock",
    "public.begin_user_moderation_reconciliation",
    "public.finish_user_moderation_reconciliation",
    "listings_block_suspended_activation",
    "listing_reports_reason_check",
    "admin_audit_logs_action_check",
    "legacy authenticated table-level moderation write grants are present for drift detection",
    "legacy moderation policy is admin-only SELECT with no write policies",
    "has_table_privilege('authenticated'",
    "pg_policies",
  ]) {
    assert.ok(preflight.includes(expected), "missing preflight probe: " + expected);
  }
});
