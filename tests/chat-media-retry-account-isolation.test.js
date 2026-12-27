import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat photo and audio retry results stay bound to the initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  for (const [name, nextName] of [["retryChatPhoto", "retryChatAudio"], ["retryChatAudio", "sendVoiceMessage"]]) {
    const start = source.indexOf("  async function " + name + "(");
    const end = source.indexOf("\n  async function " + nextName + "(", start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const handler = source.slice(start, end);
    assert.match(handler, /const requestedUserId = user\.id;/);
    assert.match(handler, /const conversationId = selectedIdRef\.current;/);
    assert.match(handler, /currentUserIdRef\.current === requestedUserId/);
    assert.match(handler, /selectedIdRef\.current === conversationId/);
    assert.match(handler, /if \(!isCurrentRequest\(\)\) return;/);
  }
  const audioStart = source.indexOf("  async function retryChatAudio(");
  const audioEnd = source.indexOf("\n  async function sendVoiceMessage(", audioStart);
  const audio = source.slice(audioStart, audioEnd);
  assert.match(audio, /if \(!isCurrentRequest\(\)\) \{\s*URL\.revokeObjectURL\(signedAudio\);/);
});
