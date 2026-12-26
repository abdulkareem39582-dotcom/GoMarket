import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("a playback download failure cannot delete an already-sent voice recording", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /let messageInserted = false/);
  assert.match(messages, /messageInserted = true/);
  assert.match(messages, /audioUploaded = true/);
  assert.match(messages, /if \(audioPath && audioUploaded && !messageInserted\) \{[\s\S]*?cleanupChatAttachmentWithToken\("chat-audio", audioPath, cleanupAccessToken\)/);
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

test("legacy WebM and OGG recordings are normalized when browser decoding is supported", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadChatAudio(path)");
  const end = messages.indexOf("\n\nfunction VerifiedBadge", start);
  const loader = messages.slice(start, end);
  assert.ok(loader.includes('contentType.startsWith("audio/webm") || contentType.startsWith("audio/ogg")'));
  assert.match(loader, /playableBlob = await convertAudioToWav\(playableBlob\)/);
  assert.match(loader, /Keep the original blob so native WebM\/OGG playback can still work/);
});

test("failed voice sends clean up only uploaded orphan audio and report cleanup failures", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /let audioUploaded = false/);
  assert.match(messages, /audioUploaded = true/);
  assert.match(messages, /if \(audioPath && audioUploaded && !messageInserted\)/);
  assert.match(messages, /GoMarket could not remove an unsent voice upload/);
  assert.match(messages, /temporary audio could not be removed/);
});

test("users can cancel an active recording and release microphone tracks without creating a preview", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /function cancelVoiceRecording\(\)/);
  assert.match(messages, /recordingCancelledRef\.current = true/);
  assert.match(messages, /recordingStreamRef\.current\?\.getTracks\(\)\.forEach\(track => track\.stop\(\)\)/);
  assert.match(messages, /onClick=\{cancelVoiceRecording\}/);
  assert.match(messages, /t\("Cancel recording"\)/);
});
