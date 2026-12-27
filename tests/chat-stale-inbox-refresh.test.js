import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("stale inbox refreshes return before changing the active account state", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function loadConversations({ silent = false } = {}) {");
  const end = source.indexOf("\n  useEffect(() => {", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const loader = source.slice(start, end);
  const accountGuard = loader.indexOf("if (currentUserIdRef.current !== requestedUserId) return;");
  const sequenceIncrement = loader.indexOf("const requestId = ++conversationLoadSequenceRef.current;");
  const loadingMutation = loader.indexOf("setLoading(true)");
  const errorMutation = loader.indexOf('setConversationLoadError("");');
  assert.notEqual(accountGuard, -1);
  assert.ok(accountGuard < sequenceIncrement);
  assert.ok(accountGuard < loadingMutation);
  assert.ok(accountGuard < errorMutation);
  assert.match(loader, /const isCurrentRequest = \(\) => currentUserIdRef\.current === requestedUserId/);
});
