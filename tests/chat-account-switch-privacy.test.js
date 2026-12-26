import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("switching accounts invalidates requests and clears the previous account's private chat state", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const previousUserIdRef = useRef\(user\.id\);/);
  const start = source.indexOf("if (previousUserIdRef.current === user.id) return;");
  const end = source.indexOf("}, [user.id]);", start);
  assert.ok(start >= 0 && end > start, "account-switch reset effect exists");
  const reset = source.slice(start, end);
  assert.match(reset, /conversationLoadSequenceRef\.current \+= 1/);
  assert.match(reset, /setConversations\(\[\]\)/);
  assert.match(reset, /setSelectedId\(null\)/);
  assert.match(reset, /setMessages\(\[\]\)/);
  assert.match(reset, /setOtherContact\(null\)/);
  assert.match(reset, /setBlockedPairs\(\[\]\)/);
  assert.match(reset, /setHiddenConversationIds\(\(\) =>/);
  assert.match(reset, /initialConversationHandledRef\.current = false/);
  assert.match(reset, /URL\.revokeObjectURL\(message\.signedAudio\)/);
});

test("initial conversation deep-link handling has a mounted ref", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /const initialConversationHandledRef = useRef\(false\);/);
  assert.match(source, /if \(initialConversationId && !initialConversationHandledRef\.current\)/);
  assert.match(source, /initialConversationHandledRef\.current = true/);
});
