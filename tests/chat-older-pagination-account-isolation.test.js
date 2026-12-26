import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("older-message pagination is bound to both the initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function loadOlderMessages()");
  const end = source.indexOf("\n  const selected =", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const loader = source.slice(start, end);
  assert.match(loader, /const requestedUserId = user\.id;/);
  assert.match(loader, /const isCurrentRequest = \(\) => currentUserIdRef\.current === requestedUserId\s*&& selectedIdRef\.current === conversationId/);
  assert.equal((loader.match(/if \(!isCurrentRequest\(\)\)/g) || []).length, 2);
  assert.match(loader, /if \(isCurrentRequest\(\)\) setOlderMessagesError/);
  assert.match(loader, /if \(isCurrentRequest\(\)\) setOlderMessagesLoading\(false\);/);
  assert.doesNotMatch(loader, /selectedIdRef\.current !== conversationId/);
});
