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
  assert.match(handler, /moderationOperationIdsRef\.current\.set\(operationKey, \{[\s\S]*operationId,[\s\S]*reason,[\s\S]*durationHours: requestDurationHours/);
  assert.match(handler, /setError\([\s\S]*Operation ID:[\s\S]*operationId/);
  assert.ok(
    handler.indexOf("if (invokeError || data?.error)") < handler.indexOf("moderationOperationIdsRef.current.delete(operationKey)"),
    "pending operation identity must be retained on an ambiguous or failed response",
  );
  assert.match(handler, /moderationOperationIdsRef\.current\.delete\(operationKey\)/);
  assert.match(dashboard, /moderationOperationIdsRef\.current\.clear\(\)/);
});
