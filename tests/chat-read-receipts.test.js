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


test("read receipt updates cannot mark the current user's own messages as read", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /\.neq\("sender_id", readerId\)/);
  assert.ok(handler.indexOf('.neq("sender_id", readerId)') < handler.indexOf('.is("read_at", null)'));
});

test("read receipt completion cannot overwrite a different account's chat state", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function markConversationSeen");
  const end = messages.indexOf("\n  useEffect", start);
  const handler = messages.slice(start, end);
  assert.match(messages, /const currentUserIdRef = useRef\(user\.id\);/);
  assert.match(handler, /const readerId = user\.id/);
  assert.match(handler, /const isCurrentAccount = \(\) => currentUserIdRef\.current === readerId/);
  assert.match(handler, /if \(!isCurrentAccount\(\)\) return;/);
  assert.match(handler, /if \(selectedIdRef\.current === conversationId\)/);
});


test("conversation inbox hydration stops immediately when the signed-in account changes", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadConversations");
  const end = messages.indexOf("\n  useEffect(() => { loadConversations();", start);
  const handler = messages.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /currentUserIdRef\.current === ownerId/);
  assert.match(handler, /buyer_id\.eq\.\$\{ownerId\},seller_id\.eq\.\$\{ownerId\}/);
  assert.match(handler, /\.eq\("user_id", ownerId\)/);
  assert.match(handler, /\.neq\("sender_id", ownerId\)/);
  assert.ok((handler.match(/if \(!isCurrentLoad\(\)\) return;/g) || []).length >= 6);
  assert.match(handler, /if \(!isCurrentLoad\(\)\) return;[\s\S]*?setConversations\(enriched\)/);
});
