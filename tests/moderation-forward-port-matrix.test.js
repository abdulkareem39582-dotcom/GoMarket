import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const doc = await readFile(
  new URL("../docs/release/production-moderation-forward-port-matrix-2026-12-29.md", import.meta.url),
  "utf8",
);

test("moderation forward-port matrix preserves historical dependency order", () => {
  const ordered = [
    "20261210000000_seller_trust_moderation.sql",
    "20261211000000_moderation_operation_lock.sql",
    "20261212000000_expired_suspension_recovery.sql",
    "20261213000000_moderation_lock_recovery.sql",
    "20261213130000_require_stale_moderation_lock_for_recovery.sql",
  ];
  let previous = -1;
  for (const name of ordered) {
    const current = doc.indexOf(name);
    assert.ok(current > previous, `${name} must remain in dependency order`);
    previous = current;
  }
});

test("moderation forward-port matrix blocks known historical defects", () => {
  assert.match(doc, /pg_try_advisory_xact_lock/);
  assert.match(doc, /SQLSTATE `40001`/);
  assert.match(doc, /acquired_at <= now\(\) - interval '180 seconds'/);
  assert.match(doc, /stale `updated_at` age of at least 180 seconds/);
  assert.match(doc, /configured origin allowlist/);
  assert.match(doc, /reject a null `conversation_id`/);
  assert.match(doc, /not an active migration/i);
  assert.match(doc, /not authorization to change any Supabase project/i);
});

test("moderation forward-port matrix requires isolated-clone behavioral rehearsal", () => {
  assert.match(doc, /isolated non-production clone/);
  assert.match(doc, /Run `supabase\/reconciliation-candidates\/20261228_production_moderation_baseline_preflight\.sql`/);
  assert.match(doc, /Run `supabase\/reconciliation-candidates\/20261228_production_moderation_postflight\.sql`/);
  assert.match(doc, /listing update concurrent with moderation/);
  assert.match(doc, /recovery rejected before 180 seconds/);
  assert.match(doc, /No production or staging changes are authorized/i);
});

const adminHardeningMigration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);

test("admin hardening remains gated on the production moderation foundation", () => {
  assert.match(doc, /does not create the missing moderation history/);
  assert.match(adminHardeningMigration, /user_moderation/);
  for (const table of [
    "user_moderation_events",
    "user_moderation_listing_snapshots",
    "user_moderation_operation_locks",
  ]) {
    assert.doesNotMatch(
      adminHardeningMigration,
      new RegExp("create\\s+table(?:\\s+if\\s+not\\s+exists)?\\s+(?:public\.)?" + table, "i"),
      "admin hardening must not be mistaken for the missing moderation foundation",
    );
  }
});

const moderationPreflight = await readFile(
  new URL("../supabase/reconciliation-candidates/20261228_production_moderation_baseline_preflight.sql", import.meta.url),
  "utf8",
);

test("production moderation baseline preflight stays catalog-only and read-only", () => {
  assert.match(moderationPreflight, /information_schema\.columns/);
  assert.match(moderationPreflight, /pg_constraint/);
  assert.match(moderationPreflight, /pg_trigger/);
  assert.doesNotMatch(
    moderationPreflight,
    /\b(insert\s+into|update\s+public\.|delete\s+from|alter\s+table|drop\s+(?:table|function)|truncate\s+table)\b/i,
  );
  assert.doesNotMatch(
    moderationPreflight,
    /from\s+public\.user_moderation\b/i,
    "preflight must not read moderation account rows",
  );
});

test("admin listing activation guard depends only on the production legacy moderation columns", () => {
  const start = adminHardeningMigration.indexOf("create or replace function private.prevent_suspended_listing_activation()");
  const end = adminHardeningMigration.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "listing activation guard definition must exist");
  const guard = adminHardeningMigration.slice(start, end);
  assert.match(guard, /m\.user_id/);
  assert.match(guard, /m\.status/);
  assert.match(guard, /m\.suspended_until/);
  assert.doesNotMatch(guard, /user_moderation_(?:events|listing_snapshots|operation_locks)/);
});

test("production moderation preflight checks every lifecycle and recovery RPC name", () => {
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
  ]) {
    assert.match(moderationPreflight, new RegExp("'" + name + "'"));
  }
  assert.match(moderationPreflight, /all moderation lifecycle and recovery RPC names are absent/);
  assert.match(moderationPreflight, /from pg_proc p/);
});


const lifecycleCandidate = await readFile(
  new URL("../supabase/reconciliation-candidates/20261229_production_moderation_lifecycle_forward_port.sql", import.meta.url),
  "utf8",
);
const lifecycleBehavior = await readFile(
  new URL("../scripts/ci/moderation-lifecycle-behavior-assertions.sql", import.meta.url),
  "utf8",
);
const lockOrderConcurrency = await readFile(
  new URL("../scripts/ci/moderation-lock-order-concurrency.sh", import.meta.url),
  "utf8",
);

test("production moderation lifecycle remains a disposable rehearsal candidate", () => {
  assert.match(lifecycleCandidate, /PRODUCTION-SPECIFIC MODERATION LIFECYCLE REHEARSAL CANDIDATE ONLY/);
  assert.match(lifecycleCandidate, /NOT AN ACTIVE SUPABASE MIGRATION/);
  assert.match(lifecycleCandidate, /do not recreate its trigger/i);
  assert.doesNotMatch(
    lifecycleCandidate,
    /create(?: or replace)? function private\.prevent_suspended_listing_activation\s*\(/i,
    "candidate must reuse the RC non-blocking listing guard",
  );
  assert.doesNotMatch(
    lifecycleCandidate,
    /create trigger listings_block_suspended_activation/i,
    "candidate must not install a duplicate listing activation trigger",
  );
});

test("production moderation lifecycle candidate contains all ten required service RPCs", () => {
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
  ]) {
    assert.match(
      lifecycleCandidate,
      new RegExp("create(?: or replace)? function public\\." + name + "\\s*\\(", "i"),
      "candidate must define " + name,
    );
  }
  assert.match(lifecycleCandidate, /p_database_status not in \('active','suspended','permanently_banned'\)/);
  assert.match(lifecycleCandidate, /from public, anon, authenticated, service_role/);
  assert.match(lifecycleCandidate, /to service_role/);
  assert.match(lifecycleCandidate, /acquired_at <= pg_catalog\.now\(\) - interval '180 seconds'/);
  assert.match(lifecycleCandidate, /updated_at <= pg_catalog\.now\(\) - interval '180 seconds'/);
});

test("final effective recovery RPC gates original and interrupted recovery locks by age", () => {
  const start = lifecycleCandidate.lastIndexOf(
    "create or replace function public.begin_user_moderation_reconciliation(",
  );
  const end = lifecycleCandidate.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "final recovery RPC definition must exist");
  const recoveryRpc = lifecycleCandidate.slice(start, end);
  assert.match(
    recoveryRpc,
    /state in \('in_progress','needs_reconciliation'\)[\s\S]*acquired_at <= pg_catalog\.now\(\) - interval '180 seconds'/,
    "original operations must be inactive for at least 180 seconds",
  );
  assert.match(
    recoveryRpc,
    /state='reconciling'[\s\S]*updated_at <= pg_catalog\.now\(\) - interval '180 seconds'/,
    "interrupted recovery attempts must be inactive for at least 180 seconds",
  );
});

test("moderation lifecycle behavior suite cleans its synthetic fixtures", () => {
  assert.match(lifecycleBehavior, /\nbegin;/i);
  assert.match(lifecycleBehavior.trimEnd(), /commit;$/i);
  assert.match(lifecycleBehavior, /set local session_replication_role = replica/i);
  assert.match(lifecycleBehavior, /delete from auth\.users where id in/i);
  for (const contract of [
    "Duplicate moderation operation was not idempotent",
    "modified-listing skip",
    "activation guard allowed a permanently banned seller",
    "Stale original operation was not claimed",
    "Stale interrupted recovery was not reclaimed",
    "recent moderation operation was incorrectly claimable",
  ]) assert.ok(lifecycleBehavior.includes(contract), contract);
});


test("service role can read moderation state but cannot write tables directly", () => {
  assert.match(lifecycleBehavior, /set local role service_role/i);
  assert.match(lifecycleBehavior, /perform count\(\*\) from public\.user_moderation/i);
  assert.match(lifecycleBehavior, /perform count\(\*\) from public\.user_moderation_events/i);
  assert.match(lifecycleBehavior, /perform count\(\*\) from public\.user_moderation_listing_snapshots/i);
  assert.match(lifecycleBehavior, /do \$service_role_write\$/);
  assert.match(lifecycleBehavior, /exception when insufficient_privilege/i);
  assert.match(lifecycleBehavior, /service_role unexpectedly performed a direct moderation-table write/i);
});

test("concurrent listing activation fails fast instead of deadlocking moderation", () => {
  assert.match(lockOrderConcurrency, /pg_advisory_xact_lock/);
  assert.match(lockOrderConcurrency, /LOCK_HELD/);
  assert.match(lockOrderConcurrency, /pg_sleep\(3\)/);
  assert.match(lockOrderConcurrency, /EXCEPTION WHEN SQLSTATE '40001'/i);
  assert.match(lockOrderConcurrency, /UPDATE public\.listings SET status='active'/);
  assert.match(lockOrderConcurrency, /failed fast with SQLSTATE 40001/);
  assert.match(lockOrderConcurrency, /trap cleanup EXIT/);
});


test("moderation lock list exposes recovery administrator identity to the read-only operator view", () => {
  const start = lifecycleCandidate.indexOf(
    "create or replace function public.list_user_moderation_operation_locks(",
  );
  const end = lifecycleCandidate.indexOf("$function$;", start);
  assert.ok(start >= 0 && end > start, "lock-list RPC definition must exist");
  const listRpc = lifecycleCandidate.slice(start, end);
  assert.match(listRpc, /'reconciliation_admin_id',\s*l\.reconciliation_admin_id/);
  assert.match(listRpc, /if not exists \(select 1 from public\.admin_users a where a\.user_id=p_admin_id\)/);
  assert.match(listRpc, /from public\.user_moderation_operation_locks l/);
});
