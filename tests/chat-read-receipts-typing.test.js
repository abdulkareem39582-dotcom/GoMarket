import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sourcePromise = readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("read receipts only mark incoming unread messages in the selected conversation", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function markConversationSeen(conversationId, list)");
  const end = source.indexOf("\n  useEffect(() => {", start);
  const fn = source.slice(start, end);
  assert.match(fn, /message\.conversation_id === conversationId/);
  assert.match(fn, /message\.sender_id !== user\.id && !message\.read_at/);
  assert.match(fn, /\.eq\("conversation_id", conversationId\)/);
  assert.match(fn, /\.neq\("sender_id", user\.id\)/);
  assert.match(fn, /\.is\("read_at", null\)/);
  assert.match(fn, /\.in\("id", unseen\)/);
});

test("read receipt UI updates with the persisted read timestamp and shows Seen only to the sender", async () => {
  const source = await sourcePromise;
  assert.match(source, /const readAt = new Date\(\)\.toISOString\(\)/);
  assert.match(source, /read_at: message\.read_at \|\| readAt/);
  assert.match(source, /m\.sender_id===user\.id&&<span className=\{m\.read_at\?"chat-read-status seen":"chat-read-status"\}>\{m\.read_at\?t\("Seen"\):t\("Sent"\)\}/);
  assert.match(source, /event:"UPDATE",schema:"public",table:"messages"/);
});

test("typing broadcasts are scoped to the current conversation channel and sender", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function sendTypingState(typing)");
  const end = source.indexOf("\n  async function handleDraftChange", start);
  const fn = source.slice(start, end);
  assert.match(fn, /typingChannelRef\.current/);
  assert.match(fn, /event: "typing", payload: \{ user_id: user\.id, typing: Boolean\(typing\) \}/);
  assert.match(fn, /catch/);
});

test("typing state is cleared when the composer loses focus or a message is sent", async () => {
  const source = await sourcePromise;
  assert.match(source, /onBlur=\{\(\)=>\{void sendTypingState\(false\);\}\}/);
  assert.match(source, /setReplyingTo\(null\);void sendTypingState\(false\);loadConversations\(\)/);
});

test("typing indicator expires if a remote client disappears without sending a stop event", async () => {
  const source = await sourcePromise;
  assert.match(source, /window\.setTimeout\(\(\) => setIsTyping\(false\), 2600\)/);
  assert.match(source, /if \(typingTimerRef\.current\) window\.clearTimeout\(typingTimerRef\.current\)/);
});

test("presence channel cleanup removes the subscription and typing timeout", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("const otherParticipantId =");
  const end = source.indexOf("async function sendTypingState", start);
  const effect = source.slice(start, end);
  assert.match(effect, /typingChannelRef\.current = null/);
  assert.match(effect, /window\.clearTimeout\(typingTimerRef\.current\)/);
  assert.match(effect, /supabase\.removeChannel\(channel\)/);
});
