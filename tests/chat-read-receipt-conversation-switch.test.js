import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("read-receipt batches stop and suppress UI writes when the account or selected conversation changes", () => {
  const start = messages.indexOf("async function markConversationSeen(");
  const end = messages.indexOf("\n  useEffect(() => {", start);
  assert.ok(start >= 0 && end > start);
  const handler = messages.slice(start, end);
  assert.match(handler, /const requestedUserId = user\.id/);
  assert.match(handler, /componentMountedRef\.current/);
  assert.match(handler, /currentUserIdRef\.current === requestedUserId/);
  assert.match(handler, /selectedIdRef\.current === conversationId/);
  assert.match(handler, /\.neq\("sender_id", requestedUserId\)/);
  assert.ok((handler.match(/if \(!isCurrentConversation\(\)\) return;/g) || []).length >= 4);
  assert.ok(handler.lastIndexOf("if (!isCurrentConversation()) return;") < handler.indexOf("setMessages("));
  assert.ok(handler.lastIndexOf("if (!isCurrentConversation()) return;") < handler.indexOf("setConversations("));
});
