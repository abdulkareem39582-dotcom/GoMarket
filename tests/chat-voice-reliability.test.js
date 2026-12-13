import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("a playback download failure cannot delete an already-sent voice recording", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /let messageInserted = false/);
  assert.match(messages, /messageInserted = true/);
  assert.match(messages, /if \(audioPath && !messageInserted\) await supabase\.storage\.from\("chat-audio"\)\.remove/);
  assert.match(messages, /Persisting the message is the send operation/);
});

test("voice messages can retry authenticated audio loading and playback", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /async function retryChatAudio\(message\)/);
  assert.match(messages, /onRetry=\{\(\) => retryChatAudio\(m\)\}/);
  assert.match(messages, /className="chat-audio-retry"/);
});

test("inbox shows a desktop conversation placeholder when no chat is selected", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(messages, /chat-panel chat-empty-panel/);
  assert.match(css, /\.messages-layout\.conversation-only \{ grid-template-columns: minmax\(230px, 300px\) minmax\(0, 1fr\); \}/);
  assert.match(css, /\.messages-layout\.conversation-only \.chat-empty-panel \{ display: none; \}/);
});


test("changing a voice source does not remove the replacement audio src", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const playerStart = messages.indexOf("function ChatAudioPlayer(");
  const playerEnd = messages.indexOf("export default function Messages", playerStart);
  assert.ok(playerStart >= 0 && playerEnd > playerStart, "ChatAudioPlayer component exists");
  const player = messages.slice(playerStart, playerEnd);
  assert.ok(player.includes("}, [activeAudioRef]);"));
  assert.ok(!player.includes("}, [src, activeAudioRef]);"));
  assert.ok(player.includes('audio.removeAttribute("src")'));
});

test("voice recordings are downsampled to compact mono 16 kHz WAV before upload", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const converterStart = messages.indexOf("async function convertAudioToWav(blob)");
  const converterEnd = messages.indexOf("async function loadChatAudio", converterStart);
  assert.ok(converterStart >= 0 && converterEnd > converterStart);
  const converter = messages.slice(converterStart, converterEnd);
  assert.ok(converter.includes("const targetRate = 16000"));
  assert.ok(converter.includes("view.setUint16(22, 1, true)"));
  assert.ok(converter.includes("view.setUint16(34, 16, true)"));
  assert.ok(converter.includes("decoded.duration * targetRate"));
  assert.ok(converter.includes("frame * decoded.sampleRate / targetRate"));
});

test("voice send completion remains scoped to the conversation it started in", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendVoiceMessage() {");
  const end = messages.indexOf("\n  async function ", start + 10);
  const send = messages.slice(start, end);
  assert.match(send, /const conversationId = selectedId/);
  assert.match(send, /conversation_id: conversationId/);
  assert.match(send, /if \(selectedIdRef\.current === conversationId\) \{/);
  assert.match(send, /current\?\.url === preview\.url/);
});

test("voice send errors and preview cleanup stay scoped to the originating chat", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function sendVoiceMessage() {");
  const end = messages.indexOf("\n  function discardVoiceMessage", start);
  const send = messages.slice(start, end);
  assert.match(send, /if \(selectedIdRef\.current === conversationId\) setError/);
  assert.match(messages.slice(end, end + 260), /URL\.revokeObjectURL\(voicePreview\.url\)/);
});

test("voice retry releases downloaded audio if its conversation changes or message disappears", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  async function retryChatAudio(message) {");
  const end = messages.indexOf("\n  async function sendVoiceMessage", start);
  const retry = messages.slice(start, end);
  assert.match(retry, /const conversationId = selectedIdRef\.current/);
  assert.match(retry, /if \(selectedIdRef\.current !== conversationId\) \{/);
  assert.match(retry, /URL\.revokeObjectURL\(signedAudio\)/);
  assert.match(retry, /if \(!current\.some\(item => item\.id === message\.id\)\)/);
});

test("voice send busy state is scoped to the originating conversation", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /const \[voiceBusyConversationIds, setVoiceBusyConversationIds\] = useState\(\[\]\)/);
  assert.match(messages, /const voiceBusy = voiceBusyConversationIds\.includes\(selectedId\)/);
  assert.match(messages, /setVoiceBusyConversationIds\(current => current\.includes\(conversationId\) \? current : \[\.\.\.current, conversationId\]\)/);
  assert.match(messages, /setVoiceBusyConversationIds\(current => current\.filter\(id => id !== conversationId\)\)/);
});
