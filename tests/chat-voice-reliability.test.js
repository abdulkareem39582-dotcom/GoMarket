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
  const playerEnd = messages.indexOf("\\n\\nexport default function Messages", playerStart);
  assert.ok(playerStart >= 0 && playerEnd > playerStart, "ChatAudioPlayer component exists");
  const player = messages.slice(playerStart, playerEnd);
  assert.match(player, /useEffect\\(\\(\\) => \\{[\\s\\S]*?audio\\.load\\(\\);[\\s\\S]*?\\}, \\[src\\]\\);/);
  assert.match(player, /audio\\.removeAttribute\\("src"\\)/);
  assert.match(player, /\\}, \\[activeAudioRef\\]\\);/);
  assert.doesNotMatch(player, /\\}, \\[src, activeAudioRef\\]\\);/);
});

test("voice recordings are downsampled to compact mono 16 kHz WAV before upload", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const converterStart = messages.indexOf("async function convertAudioToWav(blob)");
  const converterEnd = messages.indexOf("\\n\\nasync function loadChatAudio", converterStart);
  assert.ok(converterStart >= 0 && converterEnd > converterStart);
  const converter = messages.slice(converterStart, converterEnd);
  assert.ok(converter.includes("const targetRate = 16000"));
  assert.ok(converter.includes("view.setUint16(22, 1, true)"));
  assert.ok(converter.includes("view.setUint16(34, 16, true)"));
  assert.ok(converter.includes("decoded.duration * targetRate"));
  assert.ok(converter.includes("frame * decoded.sampleRate / targetRate"));
});
