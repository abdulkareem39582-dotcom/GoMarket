import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(
  new URL("../src/AdminDashboard.jsx", import.meta.url),
  "utf8",
);

test("admin moderation creates a UUID operation ID and sends it to the Edge Function", () => {
  assert.match(dashboard, /function createModerationOperationId\(\)/);
  assert.match(dashboard, /crypto\.randomUUID\(\)/);
  assert.match(dashboard, /crypto\.getRandomValues\(bytes\)/);
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  assert.match(handler, /const operationId = pendingOperation\?\.operationId \|\| createModerationOperationId\(\)/);
  assert.match(handler, /operation_id: operationId/);
});

test("ambiguous moderation retries reuse the same operation ID and request payload", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  assert.match(handler, /const pendingOperation = moderationOperationIdsRef\.current\.get\(operationKey\)/);
  assert.ok(handler.includes("const operationState = { operationId, reason, durationHours: requestDurationHours, inFlight: true };"));
  assert.ok(handler.includes("moderationOperationIdsRef.current.set(operationKey, operationState);"));
  assert.match(handler, /setError\([\s\S]*Operation ID:[\s\S]*operationId/);
  assert.ok(
    handler.indexOf("if (invokeError || data?.error)") < handler.indexOf("moderationOperationIdsRef.current.delete(operationKey)"),
    "pending operation identity must be retained on an ambiguous or failed response",
  );
  assert.match(handler, /moderationOperationIdsRef\.current\.delete\(operationKey\)/);
});

test("ambiguous moderation operation identity survives dashboard remounts in the same tab", () => {
  assert.match(dashboard, /sessionStorage\.getItem\(storageKey\)/);
  assert.match(dashboard, /sessionStorage\.setItem\(storageKey, JSON\.stringify\(value\)\)/);
  assert.match(dashboard, /sessionStorage\.removeItem\(storageKey\)/);
  assert.match(dashboard, /validId \? value : null/);
  assert.match(dashboard, /if \(pendingOperation\?\.inFlight\) return/);
  assert.match(dashboard, /inFlight: true/);
  assert.match(dashboard, /inFlight: false/);
});

test("pending moderation operation IDs are scoped to the signed-in admin", () => {
  assert.ok(dashboard.includes("const operationKey = `\u0024{user.id}:\u0024{target.id}:\u0024{action}`;"));
  assert.ok(dashboard.includes("const storageKey = `gomarket:moderation-operation:\u0024{user.id}:\u0024{target.id}:\u0024{action}`;"));
});

test("admin dashboard exposes durable moderation locks and fails closed when their status is unavailable", () => {
  assert.match(dashboard, /moderationOperationLocks, setModerationOperationLocks/);
  assert.match(dashboard, /setModerationOperationLocks\(Array\.isArray\(moderationResult\.data\?\.operation_locks\)/);
  assert.match(dashboard, /setModerationLocksReady\(!moderationResult\.error && !moderationResult\.data\?\.error && Array\.isArray/);
  assert.match(dashboard, /Unresolved moderation operations/);
  assert.match(dashboard, /lock\.target_user_id/);
  assert.match(dashboard, /lock\.operation_id/);
  assert.match(dashboard, /lock\.state/);
  assert.match(dashboard, /lock\.last_error/);
  assert.match(dashboard, /Moderation lock status could not be loaded/);
  assert.match(dashboard, /Do not start another action or retry with a new operation ID while a lock is present/);
  assert.doesNotMatch(dashboard, /moderationOperationLocks\.map\([\s\S]{0,2500}functions\.invoke\("moderate-user", \{ body: \{ action: "reconcile"/);
});

test("admin moderation lock queue has a read-only refresh action with fail-closed errors", () => {
  assert.match(dashboard, /async function refreshModerationLocks\(\)/);
  const start = dashboard.indexOf("async function refreshModerationLocks()");
  const end = dashboard.indexOf("async function moderateAccount", start);
  const refresh = dashboard.slice(start, end);
  assert.match(refresh, /body: \{ action: "list" \}/);
  assert.match(refresh, /Array\.isArray\(data\?\.operation_locks\)/);
  assert.match(refresh, /setModerationOperationLocks\(data\.operation_locks\)/);
  assert.match(refresh, /setModerationLocksReady\(false\)/);
  assert.match(refresh, /finally \{[\s\S]*setRefreshingModerationLocks\(false\)/);
  assert.match(dashboard, /onClick=\{refreshModerationLocks\}/);
  assert.match(dashboard, /disabled=\{refreshingModerationLocks\}/);
  assert.doesNotMatch(refresh, /action: "reconcile"/);
});


test("admin moderation fails closed when lock status is unavailable or the target is locked", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  assert.ok(handler.includes("if (refreshingModerationLocks || !moderationLocksReady) {"));
  assert.match(handler, /moderationOperationLocks\.find\(lock => lock\.target_user_id === target\.id\)/);
  assert.match(handler, /if \(existingLock\) \{[\s\S]*existingLock\.operation_id[\s\S]*existingLock\.state[\s\S]*return;/);
  assert.ok(
    handler.indexOf("if (refreshingModerationLocks || !moderationLocksReady)") < handler.indexOf("window.confirm"),
    "lock state must be checked before prompting or issuing a moderation request",
  );
});

test("moderation lock refreshes cannot overwrite state after an admin switch or newer refresh", () => {
  assert.match(dashboard, /const moderationLockRequestRef = useRef\(0\)/);
  assert.match(dashboard, /moderationLockRequestRef\.current \+= 1/);
  assert.match(dashboard, /const requestedUserId = user\.id/);
  assert.match(dashboard, /moderationLockRequestRef\.current === requestId/);
  assert.match(dashboard, /currentAdminUserIdRef\.current === requestedUserId/);
  assert.match(dashboard, /if \(!isCurrentRequest\(\)\) return/);
  assert.match(dashboard, /if \(isCurrentRequest\(\)\) setRefreshingModerationLocks\(false\)/);
  assert.match(dashboard, /setModerationOperationLocks\(\[\]\)/);
  assert.match(dashboard, /setModerationLocksReady\(false\)/);
});

test("remounted moderation retries verify the original reason without storing it in sessionStorage", () => {
  assert.match(dashboard, /async function hashModerationReason\(reason\)/);
  assert.match(dashboard, /crypto\.subtle\.digest\([\s\S]*SHA-256/);
  assert.match(dashboard, /reasonHash[,:]/);
  assert.match(dashboard, /pendingOperation\.reasonHash !== reasonHash/);
  assert.match(dashboard, /The reason does not match the original pending operation/);
  const writeStart = dashboard.indexOf("writePendingModerationOperation(storageKey, {");
  const writeEnd = dashboard.indexOf("});", writeStart);
  const persistedFields = dashboard.slice(writeStart, writeEnd);
  assert.match(persistedFields, /operationId/);
  assert.match(persistedFields, /durationHours/);
  assert.match(persistedFields, /reasonHash/);
  assert.doesNotMatch(persistedFields, /reason,/);
});

test("moderation lock snapshots ignore stale dashboard loads and admin-session responses", () => {
  assert.match(dashboard, /const moderationLockRequestRef = useRef\(0\)/);
  const accountEffectStart = dashboard.indexOf("moderationLockRequestRef.current += 1;");
  const accountEffectEnd = dashboard.indexOf("}, [user.id]);", accountEffectStart);
  assert.ok(accountEffectStart >= 0 && accountEffectEnd > accountEffectStart);
  const loaderStart = dashboard.indexOf("async function loadDashboard");
  const loaderEnd = dashboard.indexOf("\\n  useEffect(() => {", loaderStart);
  const loader = dashboard.slice(loaderStart, loaderEnd);
  assert.match(loader, /const moderationLockRequestId = \\+\\+moderationLockRequestRef\\.current/);
  assert.match(loader, /moderationLockRequestRef\\.current === moderationLockRequestId/);
  assert.match(loader, /currentAdminUserIdRef\\.current === requestedUserId/);
  const refreshStart = dashboard.indexOf("async function refreshModerationLocks");
  const refreshEnd = dashboard.indexOf("async function moderateAccount", refreshStart);
  const refresh = dashboard.slice(refreshStart, refreshEnd);
  assert.match(refresh, /const requestId = \\+\\+moderationLockRequestRef\\.current/);
  assert.match(refresh, /moderationLockRequestRef\\.current === requestId/);
  assert.match(refresh, /currentAdminUserIdRef\\.current === requestedUserId/);
});

test("ambiguous moderation failures immediately refresh the read-only lock queue", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  const catchStart = handler.indexOf("} catch (invokeError)");
  const responseErrorStart = handler.indexOf("if (invokeError || data?.error)");
  const successStart = handler.indexOf("moderationOperationIdsRef.current.delete(operationKey)");
  assert.ok(catchStart >= 0 && responseErrorStart > catchStart && successStart > responseErrorStart);
  const catchBlock = handler.slice(catchStart, responseErrorStart);
  const responseErrorBlock = handler.slice(responseErrorStart, successStart);
  assert.match(catchBlock, /await refreshModerationLocks\(\)/);
  assert.match(responseErrorBlock, /await refreshModerationLocks\(\)/);
  assert.match(catchBlock, /refreshModerationLocks\(\)[\s\S]*setError\([\s\S]*Operation ID:/);
  assert.match(responseErrorBlock, /refreshModerationLocks\(\)[\s\S]*setError\([\s\S]*Operation ID:/);
});

test("moderation fails closed when retry identity cannot be persisted or is from an older format", () => {
  assert.match(dashboard, /function writePendingModerationOperation\(storageKey, value\)[\s\S]*return false[\s\S]*sessionStorage\.setItem[\s\S]*return true/);
  assert.match(dashboard, /if \(!pendingOperationSaved\) \{[\s\S]*Could not safely save this moderation operation for retry/);
  assert.match(dashboard, /!pendingOperation\.reasonHash[\s\S]*This pending operation predates reason verification/);
});
