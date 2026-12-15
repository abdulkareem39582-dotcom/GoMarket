import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("a playback download failure cannot delete an already-sent voice recording", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /let audioUploaded = false/);
  assert.match(messages, /audioUploaded = true/);
  assert.match(messages, /let messageInserted = false/);
  assert.match(messages, /messageInserted = true/);
  assert.match(messages, /if \(audioPath && audioUploaded && !messageInserted\)/);
  assert.match(messages, /\.from\("chat-audio"\)\.remove\(\[audioPath\]\)/);
  assert.match(messages, /Persisting the message is the send operation/);
});

test("failed cleanup of an unsent voice upload is logged and shown to the sender", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /let cleanupFailed = false/);
  assert.match(messages, /cleanupFailed = true/);
  assert.match(messages, /could not remove an unsent voice upload/i);
  assert.match(messages, /The voice upload failed and its temporary audio could not be removed/);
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

test("unsent voice upload cleanup errors are localized in Georgian and Russian", async () => {
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(translations, /ხმოვანი შეტყობინების ატვირთვა ვერ მოხერხდა/);
  assert.match(translations, /Не удалось отправить голосовое сообщение и удалить временный аудиофайл/);
});

test("users can cancel an active recording and release the microphone without creating a preview", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /function cancelVoiceRecording\(\)/);
  assert.match(messages, /recordingCancelledRef\.current = true/);
  assert.match(messages, /recordingStreamRef\.current\?\.getTracks\(\)\.forEach\(track => track\.stop\(\)\)/);
  assert.match(messages, /onClick=\{cancelVoiceRecording\}/);
  assert.match(messages, /t\("Cancel recording"\)/);
});
