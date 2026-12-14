import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("sender stores the voice file and message before attempting local playback", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function sendVoiceMessage()");
  const end = source.indexOf("\n  function discardVoiceMessage", start);
  const fn = source.slice(start, end);
  assert.match(fn, /audioPath = user\.id \+ \"\/\" \+ conversationId \+ \"\/\"/);
  assert.match(fn, /\.from\(\"chat-audio\"\)\.upload\(audioPath, preview\.blob/);
  assert.match(fn, /\.insert\(\{ conversation_id: conversationId, sender_id: user\.id, body: \"🎤 Voice message\", audio_url: audioPath \}\)/);
  assert.match(fn, /messageInserted = true/);
  assert.match(fn, /next\.signedAudio = await loadChatAudio\(audioPath\)/);
  assert.match(fn, /if \(audioPath && !messageInserted\).*\.remove\(\[audioPath\]\)/s);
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

test("audio source replacement does not run unmount cleanup", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("function ChatAudioPlayer(");
  const end = source.indexOf("\n\nexport default function Messages", start);
  const player = source.slice(start, end);
  const cleanup = player.match(/useEffect\(\(\) => \(\) => \{([\s\S]*?)\}, \[([^\]]+)\]\);/);
  assert.ok(cleanup, "player cleanup effect exists");
  assert.equal(cleanup[2].trim(), "activeAudioRef");
  assert.match(cleanup[1], /audio\.removeAttribute\(\"src\"\)/);
});


test("voice playback errors and retry controls use localized labels", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const translations = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  assert.match(source, /errorLabel=\{t\("Audio could not be played\."\)\}/);
  assert.match(source, /retryLabel=\{t\("Retry"\)\}/);
  assert.match(source, /playLabel=\{t\("Play voice message"\)\}/);
  assert.match(source, /pauseLabel=\{t\("Pause voice message"\)\}/);
  assert.match(source, /positionLabel=\{t\("Voice message playback position"\)\}/);
  for (const language of ["EN", "KA", "RU"]) {
    const start = translations.indexOf(language + ": {");
    const end = translations.indexOf("\n  ", start + language.length + 3);
    const dictionary = translations.slice(start, end < 0 ? undefined : end);
    assert.match(dictionary, /"Audio could not be played\."/);
    assert.match(dictionary, /"Retry"/);
    assert.match(dictionary, /"Play voice message"/);
    assert.match(dictionary, /"Pause voice message"/);
    assert.match(dictionary, /"Voice message playback position"/);
  }
});
