import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("typing status broadcasts only when typing starts and stops", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("function handleDraftChange(value)");
  const end = messages.indexOf("\n  async function enableNotifications", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const handler = messages.slice(start, end);
  assert.match(handler, /if \(typing && !isBroadcastingTypingRef\.current\)/);
  assert.match(handler, /if \(!typing && isBroadcastingTypingRef\.current\)/);
  assert.match(handler, /typingBroadcastTimerRef\.current = window\.setTimeout/);
  assert.match(handler, /\}, 1800\)/);
  assert.equal((handler.match(/event: "typing"/g) || []).length, 4);
});

test("typing indicator timers are cancelled when switching conversations", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const typingBroadcastTimerRef = useRef\(null\)/);
  assert.match(messages, /if \(typingBroadcastTimerRef\.current\) window\.clearTimeout\(typingBroadcastTimerRef\.current\)/);
  assert.match(messages, /if \(typingChannelRef\.current === channel\) typingChannelRef\.current = null/);
  assert.match(messages, /typingChannelRef\.current !== channel \|\| !isBroadcastingTypingRef\.current/);
});

test("typing stops on composer blur and after a successful message send", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /function stopTypingIndicator\(\)/);
  assert.match(messages, /onBlur=\{stopTypingIndicator\}/);
  const sendStart = messages.indexOf("async function sendMessage(event)");
  const sendEnd = messages.indexOf("async function toggleReaction", sendStart);
  const sendHandler = messages.slice(sendStart, sendEnd);
  assert.ok(sendHandler.includes("stopTypingIndicator();"));
  assert.ok(sendHandler.indexOf("stopTypingIndicator();") < sendHandler.indexOf("const draftRisk"));
});

test("leaving a conversation broadcasts typing=false before removing the channel", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("if (!selectedId || !otherParticipantId)");
  const end = messages.indexOf("function handleDraftChange", start);
  const effect = messages.slice(start, end);
  assert.match(effect, /const wasTyping = isBroadcastingTypingRef\.current;[\s\S]*?if \(wasTyping\)[\s\S]*?channel\.send\(\{ type: "broadcast", event: "typing", payload: \{ user_id: requestedUserId, typing: false \} \}\)/);
  assert.ok(effect.indexOf("typing: false") < effect.indexOf("supabase.removeChannel(channel)"));
});

test("typing-stop broadcast completes before the old channel is removed", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /channel\.send\(\{ type: "broadcast", event: "typing", payload: \{ user_id: requestedUserId, typing: false \} \}\)\s*\.finally\(\(\) => \{ void supabase\.removeChannel\(channel\); \}\)/);
  const voice = messages.slice(messages.indexOf("async function sendVoiceMessage"), messages.indexOf("async function ", messages.indexOf("async function sendVoiceMessage") + 1));
  const text = messages.slice(messages.indexOf("async function sendMessage"), messages.indexOf("async function ", messages.indexOf("async function sendMessage") + 1));
  assert.ok(voice.indexOf("stopTypingIndicator();") < voice.indexOf("setVoiceBusyConversationIds"));
  assert.ok(text.indexOf("stopTypingIndicator();") < text.indexOf("const draftRisk"));
});
