import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("inbox realtime callbacks ignore events after the authenticated account changes", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf('const channel = supabase.channel("gomarket-inbox-updates-" + user.id)');
  const end = source.indexOf('.subscribe();', start);
  assert.notEqual(start, -1, "inbox realtime channel exists");
  assert.notEqual(end, -1, "inbox realtime channel subscribes");
  const subscription = source.slice(start, end);
  const callbacks = [
    /table: "messages" \}, payload => \{\s*if \(currentUserIdRef\.current !== user\.id\) return;/,
    /table: "conversations" \}, payload => \{\s*if \(currentUserIdRef\.current !== user\.id\) return;/,
    /table: "user_blocks" \}, payload => \{\s*if \(currentUserIdRef\.current !== user\.id\) return;/
  ];
  for (const contract of callbacks) assert.match(subscription, contract);
});

test("conversation refresh requests are invalidated when the account changes", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const isCurrentRequest = \(\) => currentUserIdRef\.current === requestedUserId\s*&& requestId === conversationLoadSequenceRef\.current/);
  assert.match(source, /conversationLoadSequenceRef\.current \+= 1;[\s\S]*?setConversations\(\[\]\);/);
});
