import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("typing status broadcasts only when typing starts and stops", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("function handleDraftChange(value)");
  const end = messages.indexOf("\n  async function enableNotifications", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = messages.slice(start, end);
  assert.match(handler, /if \(typing && !isBroadcastingTypingRef\.current\)/);
  assert.match(handler, /if \(!typing && isBroadcastingTypingRef\.current\)/);
  assert.match(handler, /typingBroadcastTimerRef\.current = window\.setTimeout/);
  assert.match(handler, /\}, 1800\)/);
  assert.equal((handler.match(/event: "typing"/g) || []).length, 4);
});

test("typing indicator timers are cancelled when switching conversations", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const typingBroadcastTimerRef = useRef\(null\)/);
  assert.match(messages, /if \(typingBroadcastTimerRef\.current\) window\.clearTimeout\(typingBroadcastTimerRef\.current\)/);
  assert.match(messages, /if \(typingChannelRef\.current === channel\) typingChannelRef\.current = null/);
  assert.match(messages, /typingChannelRef\.current !== channel \|\| !isBroadcastingTypingRef\.current/);
  assert.match(messages, /function stopTypingIndicator\(\)/);
  assert.match(messages, /onBlur=\{stopTypingIndicator\}/);
  assert.match(messages, /stopTypingIndicator\(\);\s*\}\s*loadConversations\(\)/);
});
