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
  assert.ok(handler.includes("const pendingOperation = moderationOperationIdsRef.current.get(operationKey)"));
  assert.ok(handler.includes("const reservation = { operationId, reason, durationHours: requestDurationHours, inFlight: true };"));
  assert.ok(handler.includes("const operationState = reservation;"));
  assert.ok(handler.includes("moderationOperationIdsRef.current.set(operationKey, operationState);"));
  const catchStart = handler.indexOf("} catch (invokeError)");
  const responseErrorStart = handler.indexOf("if (invokeError || data?.error)", catchStart);
  const successDelete = handler.indexOf("moderationOperationIdsRef.current.delete(operationKey)", responseErrorStart);
  assert.ok(catchStart >= 0 && responseErrorStart > catchStart && successDelete > responseErrorStart);
  assert.ok(handler.slice(catchStart, responseErrorStart).includes("inFlight: false"));
  assert.ok(handler.slice(responseErrorStart, successDelete).includes("inFlight: false"));
  assert.ok(handler.slice(catchStart, responseErrorStart).includes("await refreshModerationLocks();"));
  assert.ok(handler.slice(responseErrorStart, successDelete).includes("await refreshModerationLocks();"));
  assert.ok(handler.includes("Operation ID:") && handler.includes("operationId"));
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
  assert.ok(dashboard.includes("const operationKey = `\u0024{requestedAdminId}:\u0024{target.id}:\u0024{action}`;"));
  assert.ok(dashboard.includes("const storageKey = `gomarket:moderation-operation:\u0024{requestedAdminId}:\u0024{target.id}:\u0024{action}`;"));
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
  assert.ok(dashboard.includes("const moderationLockRequestRef = useRef(0);"));
  assert.ok(dashboard.includes("moderationLockRequestRef.current += 1;"));
  const loaderStart = dashboard.indexOf("async function loadDashboard");
  const loaderEnd = dashboard.indexOf("\n  useEffect(() => {", loaderStart);
  assert.ok(loaderStart >= 0 && loaderEnd > loaderStart);
  const loader = dashboard.slice(loaderStart, loaderEnd);
  assert.ok(loader.includes("const moderationLockRequestId = ++moderationLockRequestRef.current;"));
  assert.ok(loader.includes("moderationLockRequestRef.current === moderationLockRequestId"));
  assert.ok(loader.includes("currentAdminUserIdRef.current === requestedUserId"));
  const refreshStart = dashboard.indexOf("async function refreshModerationLocks");
  const refreshEnd = dashboard.indexOf("async function moderateAccount", refreshStart);
  const refresh = dashboard.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("const requestId = ++moderationLockRequestRef.current;"));
  assert.ok(refresh.includes("moderationLockRequestRef.current === requestId"));
  assert.ok(refresh.includes("currentAdminUserIdRef.current === requestedUserId"));
});

test("ambiguous moderation failures immediately refresh the read-only lock queue", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  const catchStart = handler.indexOf("} catch (invokeError)");
  const responseErrorStart = handler.indexOf("if (invokeError || data?.error)", catchStart);
  const successStart = handler.indexOf("moderationOperationIdsRef.current.delete(operationKey)", responseErrorStart);
  assert.ok(catchStart >= 0 && responseErrorStart > catchStart && successStart > responseErrorStart);
  const catchBlock = handler.slice(catchStart, responseErrorStart);
  const responseErrorBlock = handler.slice(responseErrorStart, successStart);
  assert.ok(catchBlock.includes("await refreshModerationLocks();"));
  assert.ok(responseErrorBlock.includes("await refreshModerationLocks();"));
  assert.ok(catchBlock.includes("inFlight: false"));
  assert.ok(responseErrorBlock.includes("inFlight: false"));
  assert.ok(!catchBlock.includes("clearPendingModerationOperation"));
  assert.ok(!responseErrorBlock.includes("clearPendingModerationOperation"));
});


test("moderation fails closed when retry identity cannot be persisted or is from an older format", () => {
  assert.match(dashboard, /function writePendingModerationOperation\(storageKey, value\)[\s\S]*return false[\s\S]*sessionStorage\.setItem[\s\S]*return true/);
  assert.match(dashboard, /if \(!pendingOperationSaved\) \{[\s\S]*Could not safely save this moderation operation for retry/);
  assert.match(dashboard, /!pendingOperation\.reasonHash[\s\S]*This pending operation predates reason verification/);
});

test("dashboard-wide warning exposes unresolved moderation locks and links directly to lock details", () => {
  assert.match(dashboard, /!loading && \(!moderationLocksReady \|\| moderationOperationLocks\.length > 0\)/);
  assert.match(dashboard, /role="alert"/);
  assert.match(dashboard, /moderationOperationLocks\.length/);
  assert.match(dashboard, /Moderation lock status could not be loaded\. Refresh the dashboard; do not assume there are no pending operations\./);
  assert.match(dashboard, /setTab\("users"\);[\s\S]*refreshModerationLocks\(\)/);
  assert.match(dashboard, /disabled=\{refreshingModerationLocks\}/);
});

test("moderation operation ID is reserved synchronously before asynchronous reason hashing", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  const reserve = handler.indexOf("moderationOperationIdsRef.current.set(operationKey, reservation)");
  const hash = handler.indexOf("await hashModerationReason(reason)");
  assert.ok(reserve >= 0 && hash > reserve, "reserve the operation before awaiting the reason hash");
  assert.match(handler, /const reservation = \{ operationId, reason, durationHours: requestDurationHours, inFlight: true \}/);
  assert.match(handler, /if \(pendingOperation\?\.inFlight\) return/);
  assert.match(handler, /moderationOperationIdsRef\.current\.delete\(operationKey\)[\s\S]*This browser cannot verify the original moderation reason/);
});


test("dashboard reload invalidates the previous moderation lock snapshot until fresh locks return", () => {
  const start = dashboard.indexOf("async function loadDashboard");
  const end = dashboard.indexOf(String.fromCharCode(10) + "  useEffect(() => {", start);
  const loader = dashboard.slice(start, end);
  assert.ok(start >= 0 && end > start);
  const request = loader.indexOf("const moderationLockRequestId = ++moderationLockRequestRef.current;");
  const invalidate = loader.indexOf("setModerationLocksReady(false);", request);
  const refreshing = loader.indexOf("setRefreshingModerationLocks(true);", request);
  const grantCheck = loader.indexOf("await supabase.from(\"admin_users\")", request);
  assert.ok(request >= 0 && invalidate > request && refreshing > request);
  assert.ok(grantCheck > invalidate && grantCheck > refreshing);
  const freshLockResult = loader.indexOf("setModerationLocksReady(!moderationResult.error", grantCheck);
  const clearRefreshing = loader.indexOf("setRefreshingModerationLocks(false);", freshLockResult);
  assert.ok(freshLockResult > grantCheck && clearRefreshing > freshLockResult);
  assert.ok(loader.indexOf("moderationLockRequestRef.current === moderationLockRequestId") >= 0);
});


test("moderation lock queue displays only metadata returned by the live lock-list RPC", () => {
  const start = dashboard.indexOf('moderationOperationLocks.map(lock => {');
  const end = dashboard.indexOf('</section>', start);
  const queue = dashboard.slice(start, end);
  assert.ok(start >= 0 && end > start);
  for (const field of [
    "lock.target_user_id",
    "lock.operation_id",
    "lock.admin_id",
    "lock.action",
    "lock.state",
    "lock.acquired_at",
    "lock.updated_at",
    "lock.last_error",
  ]) {
    assert.ok(queue.includes(field), `lock queue should expose ${field}`);
  }
  assert.ok(!queue.includes("lock.reconciliation_admin_id"));
});

test("moderation request is cancelled if the administrator changes during reason hashing", () => {
  const start = dashboard.indexOf("async function moderateAccount(");
  const end = dashboard.indexOf("async function updateSupportTicket", start);
  const handler = dashboard.slice(start, end);
  const hash = handler.indexOf("await hashModerationReason(reason)");
  const guard = handler.indexOf("currentAdminUserIdRef.current !== requestedAdminId");
  const invoke = handler.indexOf('invokeResult = await supabase.functions.invoke("moderate-user"');
  assert.ok(hash >= 0 && guard > hash && invoke > guard);
  assert.ok(handler.slice(guard, invoke).includes("moderationOperationIdsRef.current.delete(operationKey)"));
  assert.ok(handler.indexOf("invokeResult = await supabase.functions.invoke") >= invoke);
  assert.ok(handler.includes("const requestedAdminId = user.id;"));
});
