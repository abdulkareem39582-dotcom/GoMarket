import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const functionSource = await read("../supabase/functions/moderate-user/index.ts");
const dashboardSource = await read("../src/AdminDashboard.jsx");
const lockMigration = await read("../supabase/migrations/20261211000000_moderation_operation_lock.sql");
const suspensionMigration = await read("../supabase/migrations/20261212000000_expired_suspension_recovery.sql");
const recoveryMigration = await read("../supabase/migrations/20261213000000_moderation_lock_recovery.sql");
const auditMigration = await read("../supabase/migrations/20261213120000_admin_audit_reconciliation_action.sql");
const staleGuardMigration = await read("../supabase/migrations/20261213130000_require_stale_moderation_lock_for_recovery.sql");

test("moderation acquires the durable per-target lock before any Auth ban update", () => {
  const acquire = functionSource.indexOf('"acquire_user_moderation_lock"');
  const authUpdate = functionSource.indexOf("auth.admin.updateUserById", acquire);
  assert.ok(acquire >= 0 && authUpdate > acquire);
});

test("uncertain moderation outcomes retain a lock for manual reconciliation", () => {
  assert.match(functionSource, /mark_user_moderation_reconciliation/);
  assert.match(functionSource, /database_rpc_outcome_uncertain/);
  assert.match(functionSource, /auth_update_uncertain/);
  assert.match(functionSource, /lockHeld && activeAdminId/);
});

test("database transition requires the exact matching operation lock", () => {
  assert.match(lockMigration, /target_user_id=p_target_user_id[\s\S]*operation_id=p_operation_id[\s\S]*admin_id=p_admin_id[\s\S]*action=p_action[\s\S]*state='in_progress'/);
  assert.match(lockMigration, /apply_user_moderation_unlocked/);
  assert.match(lockMigration, /revoke all on function public\.apply_user_moderation_unlocked[\s\S]*service_role/);
});

test("operation locks are non-expiring and fail closed until explicitly resolved", () => {
  assert.match(lockMigration, /state text not null default 'in_progress'/);
  assert.doesNotMatch(lockMigration, /lease_expires_at|expires_at/);
  assert.match(lockMigration, /needs_reconciliation/);
});

test("expired suspensions preserve listing snapshots when a seller is suspended again", () => {
  assert.match(suspensionMigration, /v_state\.suspended_until <= v_now[\s\S]*p_action in \('suspend','ban'\)/);
  assert.match(suspensionMigration, /on conflict do nothing/);
  assert.match(suspensionMigration, /s\.restored_at is null/);
});

test("manual recovery requires explicit confirmation and a stale operation lock", () => {
  assert.match(staleGuardMigration, /p_confirm_no_active_request is distinct from true/);
  assert.match(staleGuardMigration, /acquired_at <= pg_catalog\.now\(\) - interval '180 seconds'/);
  assert.match(staleGuardMigration, /Wait at least 3 minutes/);
  assert.match(recoveryMigration, /state='reconciling'/);
});

test("only the exact reconciling operation can be cleared", () => {
  assert.match(recoveryMigration, /operation_id=p_operation_id[\s\S]*admin_id=p_admin_id[\s\S]*state='reconciling'/);
  assert.match(recoveryMigration, /finish_user_moderation_reconciliation/);
});

test("recovery aligns Auth with database state and verifies the result before releasing", () => {
  const recoveryStart = functionSource.indexOf('if (action === "reconcile")');
  const authUpdate = functionSource.indexOf("auth.admin.updateUserById", recoveryStart);
  const authVerify = functionSource.indexOf("auth.admin.getUserById", authUpdate);
  const release = functionSource.indexOf('"finish_user_moderation_reconciliation"', authVerify);
  assert.ok(recoveryStart >= 0 && authUpdate > recoveryStart);
  assert.ok(authVerify > authUpdate && release > authVerify);
  assert.match(functionSource, /recovery_auth_state_verification_failed/);
});

test("dashboard sends unique operation IDs and warns before manual recovery", () => {
  assert.match(dashboardSource, /operation_id: window\.crypto\.randomUUID\(\)/);
  assert.match(dashboardSource, /original moderation request has completely stopped/);
  assert.match(dashboardSource, /confirm_no_active_request: true/);
  assert.match(dashboardSource, /operation_id: lock\.operation_id/);
  assert.match(dashboardSource, /moderationLocks\.map/);
});

test("reconciliation audit action is allowed in the append-only audit stream", () => {
  assert.match(auditMigration, /drop constraint if exists admin_audit_logs_action_check/);
  assert.match(auditMigration, /'moderation_lock_reconciled'/);
  assert.match(auditMigration, /add constraint admin_audit_logs_action_check/);
});

test("moderation Edge Function restricts CORS to configured exact origins", () => {
  assert.ok(functionSource.includes('Deno.env.get("APP_ORIGINS")'));
  assert.ok(functionSource.includes('Deno.env.get("APP_ORIGIN")'));
  assert.ok(functionSource.includes('const reply = (status: number, body: Record<string, unknown>) => respond(status, body, origin);'));
  assert.ok(functionSource.includes('"Vary": "Origin"'));
  assert.ok(functionSource.includes('"Access-Control-Allow-Origin": allowed'));
  assert.equal(functionSource.includes('"Access-Control-Allow-Origin": "*"'), false);
});
