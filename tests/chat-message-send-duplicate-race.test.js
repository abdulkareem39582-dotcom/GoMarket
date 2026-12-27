import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Messages.jsx", import.meta.url), "utf8");
const start = source.indexOf("async function sendMessage(event)");
const end = source.indexOf("\n\n  async function toggleReaction", start);
const sendMessage = source.slice(start, end);

test("chat message submission uses a synchronous per-account conversation lock", () => {
  assert.ok(source.includes("const sendMessageInFlightRef = useRef(new Set())"));
  assert.ok(sendMessage.includes("const lockKey = `${senderId}:${conversationId}`"));
  assert.ok(sendMessage.includes("sendMessageInFlightRef.current.has(lockKey)"));
  assert.ok(sendMessage.indexOf("sendMessageInFlightRef.current.add(lockKey)") < sendMessage.indexOf("detectChatSafetyRisk"));
});

test("cancelled safety confirmations release the chat send lock", () => {
  assert.ok(sendMessage.includes("sendMessageInFlightRef.current.delete(lockKey);\n      return;"));
  assert.ok(sendMessage.includes("finally {\n      sendMessageInFlightRef.current.delete(lockKey);"));
});

test("chat message inserts and photo paths stay bound to the initiating account", () => {
  assert.ok(sendMessage.includes("const senderId = user.id"));
  assert.ok(sendMessage.includes("${senderId}/${conversationId}/"));
  assert.ok(sendMessage.includes("sender_id: senderId"));
  assert.ok(sendMessage.includes("user?.id === senderId"));
});

test("late chat send responses cannot overwrite a different account's local state", () => {
  assert.ok(sendMessage.includes("if (user?.id === senderId && selectedIdRef.current === conversationId)"));
  assert.ok(sendMessage.includes("if (user?.id === senderId) {"));
  assert.match(sendMessage, /if \(user\?\.id === senderId\) \{[\s\S]*setSendingConversationIds/);
});
