import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("read-receipt updates handle rejected requests without stale chat updates", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("  async function markConversationSeen(conversationId, list) {");
  const end = source.indexOf("\n  useEffect(() => {", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const markSeen = source.slice(start, end);
  assert.match(markSeen, /const requestedUserId = user\.id;/);
  assert.match(markSeen, /currentUserIdRef\.current === requestedUserId/);
  assert.match(markSeen, /selectedIdRef\.current === conversationId/);
  assert.match(markSeen, /try \{\s*for \(let index = 0; index < unseen\.length/);
  assert.match(markSeen, /catch \{\s*if \(isCurrentConversation\(\)\) \{\s*setError\(/);
  assert.match(markSeen, /\.eq\("conversation_id", conversationId\)/);
  assert.match(markSeen, /\.neq\("sender_id", requestedUserId\)/);
  assert.match(markSeen, /\.is\("read_at", null\)/);
});
