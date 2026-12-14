import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("read receipt candidates are restricted to the selected conversation and incoming messages", () => {
  const start = source.indexOf("async function markConversationSeen(conversationId, list)");
  const end = source.indexOf("\n  useEffect(() => {", start);
  const fn = source.slice(start, end);
  assert.match(fn, /message\.conversation_id === conversationId/);
  assert.match(fn, /message\.sender_id !== user\.id && !message\.read_at/);
  assert.match(fn, /\.eq\("conversation_id", conversationId\)/);
  assert.match(fn, /\.neq\("sender_id", user\.id\)/);
  assert.match(fn, /\.is\("read_at", null\)/);
});

test("typing indicator is stopped when the composer loses focus and after a successful send", () => {
  assert.match(source, /function stopTypingIndicator\(\)/);
  assert.match(source, /onBlur=\{stopTypingIndicator\}/);
  assert.match(source, /stopTypingIndicator\(\);\s*\}\s*loadConversations\(\)/);
});
