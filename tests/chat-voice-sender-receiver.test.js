import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("sender stores the voice file and message before attempting local playback", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendVoiceMessage()");
  const end = source.indexOf("\n  function discardVoiceMessage", start);
  const fn = source.slice(start, end);
  assert.match(fn, /audioPath = user\.id \+ "\/" \+ conversationId \+ "\/"/);
  assert.match(fn, /\.from\("chat-audio"\)\.upload\(audioPath, preview\.blob/);
  assert.match(fn, /\.insert\(\{ conversation_id: conversationId, sender_id: user\.id, body: "🎤 Voice message", audio_url: audioPath \}\)/);
  assert.match(fn, /audioUploaded = true/);
  assert.match(fn, /messageInserted = true/);
  assert.match(fn, /next\.signedAudio = await loadChatAudio\(audioPath\)/);
  assert.match(fn, /if \(audioPath && audioUploaded && !messageInserted\)/);
  assert.match(fn, /\.from\("chat-audio"\)\.remove\(\[audioPath\]\)/);
});

test("received voice messages are hydrated from realtime events and rendered with the same player as sent messages", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /if\(next\.audio_url\)\{try \{ next\.signedAudio = await loadChatAudio\(next\.audio_url\)/);
  assert.match(source, /if \(next\.sender_id !== user\.id/);
  assert.match(source, /m\.audio_url&&\(m\.signedAudio\|\|m\.audioLoadError\|\|m\.audioLoading\)/);
  assert.match(source, /<ChatAudioPlayer src=\{m\.signedAudio\}/);
});

test("opening an existing conversation hydrates stored voice messages for either participant", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(m\.audio_url\) \{\s*try \{ next\.signedAudio = await loadChatAudio\(m\.audio_url\)/);
  assert.match(source, /const hydrated=await Promise\.all/);
  assert.match(source, /\.download\(path\)/);
});

test("voice retry cannot attach a recording to a different conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function retryChatAudio(message)");
  const end = source.indexOf("\n  async function sendVoiceMessage", start);
  const fn = source.slice(start, end);
  assert.match(fn, /const conversationId = selectedIdRef\.current/);
  assert.match(fn, /if \(selectedIdRef\.current !== conversationId\)/);
  assert.match(fn, /URL\.revokeObjectURL\(signedAudio\)/);
});

test("legacy WebM and OGG audio are normalized when the browser can decode them", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadChatAudio(path)");
  const end = source.indexOf("\n\nfunction VerifiedBadge", start);
  const loader = source.slice(start, end);
  assert.ok(loader.includes('contentType.startsWith("audio/webm") || contentType.startsWith("audio/ogg")'));
  assert.match(loader, /playableBlob = await convertAudioToWav\(playableBlob\)/);
  assert.match(loader, /Keep the original format so browsers with native support can play it/);
});

test("voice recordings use compact mono 16 kHz WAV and stop at 120 seconds", async () => {
  const encoder = await readFile(new URL("../src/lib/chat-audio.js", import.meta.url), "utf8");
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(encoder, /export function encodeAudioBufferToWav\(decoded, targetRate = 16000\)/);
  assert.match(encoder, /view\.setUint16\(22, 1, true\)/);
  assert.match(messages, /const seconds = Math.min\(120, recordingDurationRef\.current\)/);
  assert.match(messages, /contentType: "audio\/wav"/);
});
