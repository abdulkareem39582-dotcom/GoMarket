import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const functionSource = await readFile(
  new URL("../supabase/functions/moderate-user/index.ts", import.meta.url),
  "utf8",
);
const migrationSource = await readFile(
  new URL("../supabase/migrations/20261211000000_moderation_operation_lock.sql", import.meta.url),
  "utf8",
);

const recoveryMigrationSource = await readFile(
  new URL("../supabase/migrations/20261212000000_expired_suspension_recovery.sql", import.meta.url),
  "utf8",
);

test("moderation acquires the durable per-target lock before any Auth ban update", () => {
  const acquire = functionSource.indexOf('"acquire_user_moderation_lock"');
  const authUpdate = functionSource.indexOf("auth.admin.updateUserById");
  assert.notEqual(acquire, -1, "Edge Function must acquire a durable lock");
  assert.notEqual(authUpdate, -1, "Edge Function must update Supabase Auth");
  assert.ok(acquire < authUpdate, "lock acquisition must precede Auth side effects");
});

test("uncertain moderation outcomes retain the lock for manual reconciliation", () => {
  assert.match(functionSource, /mark_user_moderation_reconciliation/);
  assert.match(functionSource, /database_rpc_outcome_uncertain/);
  assert.match(functionSource, /auth_update_uncertain/);
  assert.match(functionSource, /lockHeld && activeAdminId/);
});

test("database transition requires the exact matching operation lock", () => {
  assert.match(migrationSource, /target_user_id=p_target_user_id[\s\S]*operation_id=p_operation_id[\s\S]*admin_id=p_admin_id[\s\S]*action=p_action[\s\S]*state='in_progress'/);
  assert.match(migrationSource, /apply_user_moderation_unlocked/);
  assert.match(migrationSource, /revoke all on function public\.apply_user_moderation_unlocked[\s\S]*service_role/);
});

test("operation locks are non-expiring and fail closed until explicitly resolved", () => {
  assert.match(migrationSource, /state text not null default 'in_progress'/);
  assert.doesNotMatch(migrationSource, /lease_expires_at|expires_at/);
  assert.match(migrationSource, /needs_reconciliation/);
});

test("expired suspensions can be renewed without orphaning old listing snapshots", () => {
  assert.match(recoveryMigrationSource, /v_state\.suspended_until > v_now then/);
  assert.match(recoveryMigrationSource, /v_state\.suspended_until <= v_now[\s\S]*p_action in \('suspend','ban'\)/);
  assert.match(recoveryMigrationSource, /v_paused_count := v_paused_count \+ v_total_snapshots/);
  assert.match(recoveryMigrationSource, /s\.restored_at is null[\s\S]*on conflict do nothing/);
});

test("expired-suspension carry-forward does not overwrite old listing edit baselines", () => {
  assert.match(recoveryMigrationSource, /and s\.listing_id = any\(v_listing_ids\)/);
});

test("permanent ban after suspension expiry also captures newly active listings", () => {
  assert.match(recoveryMigrationSource, /and v_state\.suspended_until > v_now and v_state\.current_event_id is not null/);
  assert.match(recoveryMigrationSource, /elsif v_has_state and v_state\.status = 'suspended'[\s\S]*v_state\.suspended_until <= v_now[\s\S]*p_action in \('suspend','ban'\)/);
});

test("re-suspension deduplicates previously snapshotted listings without resetting their baseline", () => {
  assert.match(recoveryMigrationSource, /on conflict do nothing/);
  assert.match(recoveryMigrationSource, /prior\.suspension_event_id = v_state\.current_event_id[\s\S]*prior\.listing_id = active\.listing_id/);
  assert.match(recoveryMigrationSource, /prior\.suspension_event_id = v_suspension_event_id[\s\S]*prior\.listing_id = s\.listing_id/);
});
