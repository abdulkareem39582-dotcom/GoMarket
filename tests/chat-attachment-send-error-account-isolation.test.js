import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("photo and voice send failures cannot update a different signed-in account", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const voiceStart = source.indexOf("  async function sendVoiceMessage()");
  const voiceEnd = source.indexOf("\n  function discardVoiceMessage", voiceStart);
  const photoStart = source.indexOf("  async function sendMessage(event) {");
  const photoEnd = source.indexOf("\n  async function toggleReaction", photoStart);
  assert.notEqual(voiceStart, -1);
  assert.notEqual(voiceEnd, -1);
  assert.notEqual(photoStart, -1);
  assert.notEqual(photoEnd, -1);
  const voice = source.slice(voiceStart, voiceEnd);
  const photo = source.slice(photoStart, photoEnd);
  assert.match(voice, /if \(currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{\s*setError\(/);
  assert.match(voice, /finally \{\s*if \(currentUserIdRef\.current === user\.id\) \{\s*setVoiceBusyConversationIds/);
  assert.match(photo, /if \(currentUserIdRef\.current === user\.id && selectedIdRef\.current === conversationId\) \{\s*setError\(/);
  assert.match(photo, /finally \{\s*if \(currentUserIdRef\.current === user\.id\) \{\s*setSendingConversationIds/);
  assert.match(photo, /if \(currentUserIdRef\.current === user\.id\) loadConversations\(\)/);
});
