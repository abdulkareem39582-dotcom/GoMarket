import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("notification permission results cannot update a different account session", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function enableNotifications() {");
  const end = source.indexOf("\n  async function startVoiceRecording", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id;/);
  assert.match(handler, /const isCurrentAccount = \(\) => componentMountedRef\.current\s*&& currentUserIdRef\.current === requestedUserId/);
  assert.match(handler, /if \(!isCurrentAccount\(\)\) return;/);
  const permissionAwait = handler.indexOf("await Notification.requestPermission()");
  const postAwaitGuard = handler.indexOf("if (!isCurrentAccount()) return;", permissionAwait);
  const stateUpdate = handler.indexOf("setNotificationsEnabled(permission === \"granted\")");
  assert.ok(permissionAwait >= 0);
  assert.ok(postAwaitGuard > permissionAwait);
  assert.ok(stateUpdate > postAwaitGuard);
  assert.match(handler, /catch \{\s*if \(isCurrentAccount\(\)\)/);
});
