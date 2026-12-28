import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const moderation = await readFile(
  new URL("../supabase/functions/moderate-user/index.ts", import.meta.url),
  "utf8",
);
const cleanup = await readFile(
  new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url),
  "utf8",
);

test("moderation Edge Function validates the caller JWT and administrator membership", () => {
  assert.match(moderation, /auth\.getUser\(token\)/);
  assert.match(moderation, /\.from\(["']admin_users["']\)/);
  assert.match(moderation, /\.eq\(["']user_id["'],\s*adminId\)/);
  assert.match(moderation, /verify_jwt\s*=\s*true|auth\.getUser\(token\)/);
});

test("moderation Edge Function restricts browser origins instead of wildcard CORS", () => {
  assert.match(moderation, /function allowedOrigin\(origin: string \| null\)/);
  assert.match(moderation, /APP_ORIGINS/);
  assert.match(moderation, /Access-Control-Allow-Origin/);
  assert.doesNotMatch(moderation, /["']Access-Control-Allow-Origin["']\s*:\s*["']\*["']/);
});

test("moderation recovery tracks a claimed lock for unexpected-error reconciliation", () => {
  const claim = moderation.indexOf('rpc(\n        "begin_user_moderation_reconciliation"');
  const tracked = moderation.indexOf("lockHeld = true;", claim);
  const catchBlock = moderation.indexOf("} catch (error) {", tracked);
  const retained = moderation.indexOf("if (lockHeld && activeAdminId && activeTargetUserId && activeOperationId)", catchBlock);
  assert.ok(claim >= 0 && tracked > claim && catchBlock > tracked && retained > catchBlock);
  assert.match(moderation, /mark_user_moderation_reconciliation/);
});

test("listing photo cleanup verifies ownership and deletes with the caller JWT", () => {
  assert.match(cleanup, /auth\.getUser\(token\)/);
  assert.match(cleanup, /\.select\(["']id,user_id["']\)/);
  assert.match(cleanup, /listing\.user_id !== authData\.user\.id/);
  assert.match(cleanup, /const userClient = createClient/);
  assert.match(cleanup, /userClient\.storage/);
  assert.match(cleanup, /\.from\(["']listing-photos["']\)/);
  assert.match(cleanup, /\.remove\(paths\)/);
});

test("moderation lock remains tracked when reconciliation-state persistence fails", () => {
  const helperStart = moderation.indexOf("const retainForReconciliation = async");
  const helperEnd = moderation.indexOf("let activeAdminId", helperStart);
  const helper = moderation.slice(helperStart, helperEnd);
  assert.match(helper, /if \(error \|\| marked !== true\) \{[\s\S]*throw new Error/);
  assert.match(helper, /data: marked/);
  assert.match(helper, /lockHeld = false;\s*return true/);
  assert.match(helper, /const tryRetainForReconciliation = async/);

  const recoveryStart = moderation.indexOf('if (action === "reconcile")');
  const recoveryEnd = moderation.indexOf("// A retry after a committed moderation event", recoveryStart);
  const recovery = moderation.slice(recoveryStart, recoveryEnd);
  assert.doesNotMatch(recovery, /adminClient\.rpc\("mark_user_moderation_reconciliation"/);
  assert.match(recovery, /await retainForReconciliation\(/);

  const catchStart = moderation.lastIndexOf("} catch (error) {");
  assert.match(moderation.slice(catchStart), /tryRetainForReconciliation/);
});
