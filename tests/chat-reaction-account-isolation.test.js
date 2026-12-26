import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("reaction mutations and refreshes remain bound to the initiating account and chat", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function toggleReaction(message, reaction) {");
  const end = source.indexOf("\n  async function deleteMessage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id;/);
  assert.match(handler, /const conversationId = selectedId;/);
  assert.match(handler, /const isCurrentRequest = \(\) => currentUserIdRef\.current === requestedUserId\s*&& selectedIdRef\.current === conversationId/);
  assert.match(handler, /message\.conversation_id !== conversationId/);
  assert.equal((handler.match(/if \(!isCurrentRequest\(\)\) return;/g) || []).length, 2);
  assert.match(handler, /messagesRef\.current\.filter\(item => item\.conversation_id === conversationId\)/);
  assert.match(handler, /if \(!isCurrentRequest\(\)\) return;\s*if \(refreshError\)/);
});
