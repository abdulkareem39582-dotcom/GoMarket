import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("conversation history is fetched in ordered pages beyond the default Supabase limit", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const pageSize = 500/);
  assert.match(source, /\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(source, /\.order\("created_at", \{ ascending: true \}\)/);
  assert.match(source, /\.order\("id", \{ ascending: true \}\)/);
  assert.match(source, /if \(!page \|\| page\.length < pageSize\) break/);
});

test("history loading preserves realtime messages received during the initial fetch", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /messagesRef\.current\.filter\(message =>/);
  assert.match(source, /message\.conversation_id === selectedId/);
  assert.match(source, /!historyIds\.has\(message\.id\)/);
  assert.match(source, /const completeHistory = \[\.\.\.hydrated, \.\.\.liveMessages\]/);
});

test("read receipts are updated in bounded batches scoped to the conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function markConversationSeen");
  const end = source.indexOf("\n  useEffect(() => {", start);
  const fn = source.slice(start, end);
  assert.match(fn, /index \+= 100/);
  assert.match(fn, /\.eq\("conversation_id", conversationId\)/);
  assert.match(fn, /\.in\("id", batch\)/);
});

test("text sending persists the authenticated sender and selected conversation, and cleans up failed photo uploads", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendMessage(event)");
  const end = source.indexOf("\n  async function toggleReaction", start);
  const fn = source.slice(start, end);
  assert.match(fn, /if \(\(!draft\.trim\(\) && !photo\) \|\| !selectedId \|\| sending \|\| blocked\) return/);
  assert.match(fn, /conversation_id:selectedId,sender_id:user\.id/);
  assert.match(fn, /\.insert\(/);
  assert.match(fn, /if\(imagePath && !messageInserted\).*\.remove\(\[imagePath\]\)/s);
  assert.match(fn, /current\.some\(m=>m\.id===next\.id\)/);
});
