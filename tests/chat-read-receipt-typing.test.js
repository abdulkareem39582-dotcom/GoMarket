import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("read receipts are scoped to incoming messages in the active conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function markConversationSeen");
  const end = source.indexOf("\n  useEffect(() => {", start);
  const handler = source.slice(start, end);
  assert.ok(handler.includes("m.conversation_id === conversationId"));
  assert.ok(handler.includes('.eq("conversation_id", conversationId)'));
  assert.ok(handler.includes('.neq("sender_id", user.id)'));
  assert.ok(handler.includes('.is("read_at", null)'));
});

test("typing stops on composer blur, message send, voice send and conversation exit", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.ok(source.includes("onBlur={stopTypingIndicator}"));
  const textSend = source.slice(source.indexOf("async function sendMessage"), source.indexOf("async function ", source.indexOf("async function sendMessage") + 1));
  assert.ok(textSend.includes("stopTypingIndicator();"));
  const voiceSend = source.slice(source.indexOf("async function sendVoiceMessage"), source.indexOf("async function ", source.indexOf("async function sendVoiceMessage") + 1));
  assert.ok(voiceSend.includes("stopTypingIndicator();"));
  assert.ok(source.includes('payload: { user_id: user.id, typing: false }'));
  assert.ok(source.includes(".finally(() => { void supabase.removeChannel(channel); })"));
});
