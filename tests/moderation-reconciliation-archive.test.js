import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const archive = "../supabase/reconciliation-source/historical-pr16/";

test("historical moderation SQL remains outside the active Supabase migration directory", async () => {
  const readme = await readFile(new URL(archive + "README.md", import.meta.url), "utf8");
  assert.match(readme, /not a deployable migration set/i);
  assert.match(readme, /Never run these archived SQL files directly/i);

  for (const name of [
    "20261210000000_seller_trust_moderation.sql",
    "20261211000000_moderation_operation_lock.sql",
    "20261212000000_expired_suspension_recovery.sql",
    "20261213000000_moderation_lock_recovery.sql",
    "20261213130000_require_stale_moderation_lock_for_recovery.sql",
  ]) {
    const source = await readFile(new URL(archive + name, import.meta.url), "utf8");
    assert.match(source, /ARCHIVAL REFERENCE ONLY/);
    assert.match(source, /intentionally outside supabase\/migrations/);
    assert.match(source, /begin;/i);
    assert.match(source, /commit;/i);
  }
});

test("archived manual moderation recovery requires a stale lock and service-role-only execution", async () => {
  const migration = await readFile(
    new URL(archive + "20261213130000_require_stale_moderation_lock_for_recovery.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /acquired_at\s*<=\s*pg_catalog\.now\(\)\s*-\s*interval\s*'180 seconds'/i);
  assert.match(migration, /revoke all on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)\s+from public,anon,authenticated/i);
  assert.match(migration, /grant execute on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)\s+to service_role/i);
});

test("reconciliation candidate allows takeover only after the prior recovery lock is stale", async () => {
  const candidate = await readFile(
    new URL("../supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql", import.meta.url),
    "utf8",
  );
  assert.match(candidate, /RECONCILIATION CANDIDATE ONLY/);
  assert.match(candidate, /state in \('in_progress','needs_reconciliation'\)[\s\S]*acquired_at <= pg_catalog\.now\(\) - interval '180 seconds'/i);
  assert.match(candidate, /state='reconciling'[\s\S]*updated_at <= pg_catalog\.now\(\) - interval '180 seconds'/i);
  assert.match(candidate, /revoke all on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)\s+from public,anon,authenticated/i);
  assert.match(candidate, /grant execute on function public\.begin_user_moderation_reconciliation\(uuid,uuid,uuid,boolean\)\s+to service_role/i);
});


test("stale reconciliation retry is bound to the exact target and operation with explicit admin confirmation", async () => {
  const candidate = await readFile(
    new URL("../supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql", import.meta.url),
    "utf8",
  );
  assert.match(candidate, /p_confirm_no_active_request is distinct from true/);
  assert.match(candidate, /public\.admin_users a where a\.user_id=p_admin_id/);
  assert.match(candidate, /p_admin_id=p_target_user_id/);
  assert.match(candidate, /target_user_id=p_target_user_id[\s\S]*operation_id=p_operation_id/);
  assert.match(candidate, /set state='reconciling'[\s\S]*reconciliation_admin_id=p_admin_id[\s\S]*updated_at=pg_catalog\.now\(\)/);
  assert.match(candidate, /if not found then[\s\S]*another request is still active/i);
  assert.match(candidate, /set search_path = ''/);
  assert.match(candidate, /from public,anon,authenticated/);
  assert.match(candidate, /to service_role/);
  assert.doesNotMatch(candidate, /grant execute[\s\S]{0,180}\bto\s+(?:public|anon|authenticated)\b/i);
});

test("stale reconciliation retry candidate remains outside the active migration ledger", async () => {
  const candidate = await readFile(
    new URL("../supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql", import.meta.url),
    "utf8",
  );
  assert.match(candidate, /intentionally outside supabase\/migrations/);
  assert.match(candidate, /RECONCILIATION CANDIDATE ONLY/);
});


test("stale recovery takeover is one atomic compare-and-set update", async () => {
  const candidate = await readFile(
    new URL("../supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql", import.meta.url),
    "utf8",
  );
  const updates = candidate.match(/update public\\.user_moderation_operation_locks/gi) ?? [];
  assert.equal(updates.length, 1, "takeover must be serialized by one conditional row update");
  assert.match(candidate, /where target_user_id=p_target_user_id\\s+and operation_id=p_operation_id/i);
  assert.match(
    candidate,
    /and \\(\\s*\\(\\s*state in \\('in_progress','needs_reconciliation'\\)\\s+and acquired_at <= pg_catalog\\.now\\(\\) - interval '180 seconds'\\s*\\)\\s+or \\(\\s*state='reconciling'\\s+and updated_at <= pg_catalog\\.now\\(\\) - interval '180 seconds'\\s*\\)\\s*\\)/i,
  );
  assert.match(candidate, /returning \\* into v_lock/i);
  assert.doesNotMatch(candidate, /select \\* into v_lock[\\s\\S]*from public\\.user_moderation_operation_locks/i);
});
