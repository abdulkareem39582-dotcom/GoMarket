import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("initial message history preserves realtime messages received while loading", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const historyIds = new Set\(hydrated\.map\(message => message\.id\)\)/);
  assert.match(source, /messagesRef\.current\.filter\(message =>/);
  assert.match(source, /message\.conversation_id === selectedId && !historyIds\.has\(message\.id\)/);
  assert.match(source, /const completeHistory = \[\.\.\.hydrated, \.\.\.liveMessages\]/);
  assert.match(source, /setMessages\(completeHistory\)/);
  assert.match(source, /markConversationSeen\(selectedId,completeHistory\)/);
});

test("read receipts are updated in bounded batches scoped to the conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function markConversationSeen");
  const end = source.indexOf("\n  useEffect(() => {", start);
  const fn = source.slice(start, end);
  assert.match(fn, /index \+= 100/);
  assert.match(fn, /\.eq\("conversation_id", conversationId\)/);
  assert.match(fn, /\.in\("id", batch\)/);
  assert.match(fn, /\.is\("read_at", null\)/);
});

test("text sending persists the authenticated sender and selected conversation, and cleans up failed photo uploads", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("\n  async function toggleReaction", start);
  const fn = source.slice(start, end);
  assert.match(fn, /const senderId = user\.id/);
  assert.match(fn, /sendMessageInFlightRef\.current\.has\(lockKey\)/);
  assert.match(fn, /sendMessageInFlightRef\.current\.add\(lockKey\)/);
  assert.match(fn, /conversation_id:\s*conversationId,\s*sender_id:\s*senderId/);
  assert.match(fn, /\.insert\(/);
  assert.match(fn, /if \(imagePath && !messageInserted\)[\s\S]*?\.remove\(\[imagePath\]\)/);
  assert.match(fn, /current\.some\(m=>m\.id===next\.id\)/);
});
