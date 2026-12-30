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

test("moderation Auth reconciliation is disabled until external request completion can be proven", () => {
  assert.doesNotMatch(moderation, /\["suspend",\s*"ban",\s*"restore",\s*"reconcile"\]/);
  assert.doesNotMatch(moderation, /if \(action === ["']reconcile["']\)/);
  assert.doesNotMatch(moderation, /confirm_no_active_request/);
  assert.match(moderation, /if \(!\["suspend", "ban", "restore"\]\.includes\(action\)\)/);
});

test("listing photo cleanup verifies ownership and deletes with the caller JWT", () => {
  assert.match(cleanup, /auth\.getUser\(token\)/);
  assert.match(cleanup, /\.select\(["']id,user_id["']\)/);
  assert.match(cleanup, /listing\.user_id !== authData\.user\.id/);
  assert.match(cleanup, /const userClient = createClient/);
  assert.match(cleanup, /userClient\.storage/);
  assert.match(cleanup, /\.from\(["']listing-photos["']\)/);
  assert.match(cleanup, /\.remove\(\[path\]\)/);
});

test("moderation lock remains tracked when reconciliation-state persistence fails", () => {
  const helperStart = moderation.indexOf("const retainForReconciliation = async");
  const helperEnd = moderation.indexOf("let activeAdminId", helperStart);
  const helper = moderation.slice(helperStart, helperEnd);
  assert.match(helper, /if \(error \|\| marked !== true\) \{[\s\S]*throw new Error/);
  assert.match(helper, /data: marked/);
  assert.match(helper, /lockHeld = false;\s*return true/);
  assert.match(helper, /const tryRetainForReconciliation = async/);

  assert.doesNotMatch(moderation, /if (action === "reconcile")/);

  const catchStart = moderation.lastIndexOf("} catch (error) {");
  assert.match(moderation.slice(catchStart), /tryRetainForReconciliation/);
});


test("listing photo cleanup rejects duplicate, foreign-owner, traversal, and malformed object paths", () => {
  assert.match(cleanup, /const paths = \[\.\.\.new Set\(suppliedPaths\)\]/);
  assert.match(cleanup, /paths\.length !== suppliedPaths\.length/);
  assert.match(cleanup, /!path\.startsWith\(authData\.user\.id \+ "\/"\)/);
  assert.match(cleanup, /path\.split\("\/"\)\.length !== 2/);
  assert.match(cleanup, /segment === "\." \|\| segment === "\.\."/);
  assert.match(cleanup, /path\.includes\("\\\\"\)/);
  assert.match(cleanup, /path\.length > 512/);
});

test("listing photo cleanup sorts multi-object paths before Storage deletion", () => {
  assert.match(cleanup, /const paths = \[\.\.\.new Set\(suppliedPaths\)\]\.sort\(\)/);
  const loopStart = cleanup.indexOf("for (const path of paths)");
  const removeCall = cleanup.indexOf(".remove([path])", loopStart);
  assert.ok(loopStart > cleanup.indexOf("const paths = [...new Set(suppliedPaths)].sort()"));
  assert.ok(removeCall > loopStart);
  assert.doesNotMatch(cleanup, /\.remove\(paths\)/);
  assert.doesNotMatch(cleanup, /Promise\.all\s*\(/);
});

test("listing photo cleanup never uses the service-role client for Storage deletion", () => {
  const deletionStart = cleanup.indexOf("const { data: deletedObjects, error: removeError }");
  assert.ok(deletionStart > 0);
  const deletion = cleanup.slice(deletionStart, cleanup.indexOf("if (removeError)", deletionStart));
  assert.match(deletion, /userClient\.storage/);
  assert.doesNotMatch(deletion, /admin\.storage|serviceRoleKey/);
});

test("listing photo cleanup reports only objects Storage confirms were deleted", () => {
  assert.match(cleanup, /deletedObjects \|\| \[\]/);
  assert.match(cleanup, /object\?\.name === path/);
  assert.match(cleanup, /const retainedPaths = paths\.filter\(\(path\) => !deletedSet\.has\(path\)\)/);
  assert.match(cleanup, /deleted_paths: deletedPaths/);
  assert.match(cleanup, /retained_paths: retainedPaths/);
});

test("listing photo cleanup rejects unsupported methods and missing bearer tokens", () => {
  assert.match(cleanup, /req\.method !== "POST"/);
  assert.match(cleanup, /!token \|\| token === authorization/);
  assert.match(cleanup, /req\.method === "OPTIONS"/);
});

test("listing photo cleanup CORS is explicit and varies by origin", () => {
  assert.match(cleanup, /function allowedOrigin\(origin: string \| null\)/);
  assert.match(cleanup, /APP_ORIGINS/);
  assert.match(cleanup, /"Vary": "Origin"/);
  assert.doesNotMatch(cleanup, /"Access-Control-Allow-Origin": "\*"/);
});


test("listing photo cleanup does not claim zero deletions after an ambiguous Storage failure", () => {
  assert.match(cleanup, /The cleanup result could not be confirmed/);
  assert.match(cleanup, /Refresh the listing before retrying/);
  assert.doesNotMatch(cleanup, /No photos were intentionally deleted/);
});


test("idempotent moderation retry verifies the exact operation lock before reporting success", () => {
  const retryStart = moderation.indexOf("if (priorOperation) {");
  const retryEnd = moderation.indexOf("// Acquire a durable per-target lock", retryStart);
  const retry = moderation.slice(retryStart, retryEnd);
  assert.ok(retryStart >= 0 && retryEnd > retryStart);
  assert.match(retry, /list_user_moderation_operation_locks/);
  assert.match(retry, /Array\.isArray\(operationLocks\)/);
  assert.match(retry, /lock\.target_user_id === targetUserId && lock\.operation_id === operationId/);
  assert.match(retry, /if \(matchingLock\) \{[\s\S]*return reply\(409,[\s\S]*committed: true[\s\S]*operation_lock_state: matchingLock\.state/);
  assert.match(retry, /return reply\(200,[\s\S]*idempotent: true/);
  assert.ok(
    retry.indexOf("list_user_moderation_operation_locks") < retry.indexOf("return reply(200,"),
    "lock verification must happen before an idempotent success response",
  );
});

test("moderation Edge Function reads current state but performs all state writes through RPCs", () => {
  assert.ok(moderation.includes('"apply_user_moderation"'), "moderation state transition must use the reviewed RPC");
  assert.doesNotMatch(
    moderation,
    /\.from\(["']user_moderation["']\)[\s\S]{0,240}\.\s*(?:insert|update|upsert|delete)\s*\(/,
    "service-role Edge Function must not directly mutate moderation state",
  );
  for (const name of [
    "acquire_user_moderation_lock",
    "apply_user_moderation",
    "release_user_moderation_lock",
    "mark_user_moderation_reconciliation",
  ]) assert.ok(moderation.includes(name), "missing service moderation RPC " + name);
});

test("moderation and listing-photo cleanup allow the same known GoMarket Vercel alias", async () => {
  const cleanup = await readFile(
    new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url),
    "utf8",
  );
  const knownAliases = [
    "https://go-market-one.vercel.app",
    "https://go-market-91a0xdhgl-go-market2.vercel.app",
  ];
  for (const alias of knownAliases) {
    assert.ok(moderation.includes(alias), "moderation must allow " + alias);
    assert.ok(cleanup.includes(alias), "photo cleanup must allow " + alias);
  }
});

test("moderation list endpoint returns durable operation locks only after admin verification", () => {
  const listStart = moderation.indexOf('if (action === "list") {');
  const listEnd = moderation.indexOf('if (!["suspend", "ban", "restore"].includes(action))', listStart);
  const listHandler = moderation.slice(listStart, listEnd);
  assert.ok(listStart >= 0 && listEnd > listStart);
  assert.match(listHandler, /\.from\("user_moderation"\)/);
  assert.match(listHandler, /list_user_moderation_operation_locks/);
  assert.match(listHandler, /if \(lockListError\)/);
  assert.match(listHandler, /operation_locks: operationLocks \|\| \[\]/);
  assert.match(moderation.slice(0, listStart), /if \(grantError \|\| !adminGrant\)[\s\S]*return reply\(403/);
});
