import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("read receipts use one timestamp and only update messages still unread", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /const readAt = new Date\(\)\.toISOString\(\)/);
  assert.match(handler, /\.is\("read_at", null\)/);
  assert.match(handler, /\.update\(\{ read_at: readAt \}\)/);
  assert.doesNotMatch(handler, /read_at:new Date\(\)\.toISOString\(\)/);
});

test("failed read receipt updates do not clear the inbox unread count", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /if \(readError\) \{[\s\S]*?return;[\s\S]*?\}/);
  assert.match(handler, /setConversations\(current => current\.map\(conversation =>/);
});


test("read receipts only mark unread messages from the same conversation and another sender", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /message\.conversation_id === conversationId/);
  assert.match(handler, /message\.sender_id !== requestedUserId && !message\.read_at/);
  assert.match(handler, /\.eq\("conversation_id", conversationId\)/);
  assert.match(handler, /\.neq\("sender_id", requestedUserId\)/);
});


test("read receipts only mark unread messages from the same conversation and another sender", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /message\.conversation_id === conversationId/);
  assert.match(handler, /message\.sender_id !== requestedUserId && !message\.read_at/);
  assert.match(handler, /\.eq\("conversation_id", conversationId\)/);
  assert.match(handler, /\.neq\("sender_id", requestedUserId\)/);
});
