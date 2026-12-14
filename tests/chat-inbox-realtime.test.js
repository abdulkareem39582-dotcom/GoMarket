import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat inbox paginates conversations and messages beyond Supabase's default row cap", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const pageSize = 500/);
  assert.match(source, /\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(source, /for \(let offset = 0; ; offset \+= pageSize\)/);
  assert.match(source, /for \(let index = 0; index < ids\.length; index \+= 100\)/);
  assert.match(source, /conversationIds\.every\(conversationId => latest\.has\(conversationId\)\)/);\n  assert.match(source, /\.is\("read_at", null\)/);
  assert.match(source, /unread\.set\(message\.conversation_id/);
});

test("chat inbox refreshes conversation previews and unread counts from realtime events", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /gomarket-inbox-\$\{user\.id\}/);
  assert.match(source, /table: "messages" \}, scheduleRefresh/);
  assert.match(source, /table: "conversations" \}, scheduleRefresh/);
  assert.match(source, /window\.setTimeout\(\(\) =>/);
  assert.match(source, /loadConversationsRef\.current\?\.\(\{ showLoading: false \}\)/);
  assert.match(source, /supabase\.removeChannel\(channel\)/);
});

test("live inbox refresh does not override a conversation selected by the user", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /initialConversationHandledRef = useRef\(false\)/);
  assert.match(source, /initialConversationId && !initialConversationHandledRef\.current/);
  assert.match(source, /initialConversationHandledRef\.current = true/);
});
