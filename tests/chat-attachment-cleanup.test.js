import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat message rows are deleted before their storage attachments", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function deleteMessage(message)");
  const end = messages.indexOf("\n  async function saveContact", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const deletion = messages.slice(start, end);
  const rowDelete = deletion.indexOf('.from("messages")');
  const photoCleanup = deletion.indexOf('.from("chat-photos").remove');
  const audioCleanup = deletion.indexOf('.from("chat-audio").remove');
  assert.ok(rowDelete >= 0);
  assert.ok(photoCleanup === -1 || rowDelete < photoCleanup);
  assert.ok(audioCleanup === -1 || rowDelete < audioCleanup);
  assert.match(deletion, /\.select\("id"\)\s*\.maybeSingle\(\)/);
  assert.match(deletion, /if\(!deletedMessage\) throw/);
});

test("attachment cleanup failures do not report a failed message deletion", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function deleteMessage(message)");
  const end = messages.indexOf("\n  async function saveContact", start);
  const deletion = messages.slice(start, end);
  assert.match(deletion, /Promise\.allSettled\(cleanupTasks\)/);
  assert.match(deletion, /Message deleted, but an attachment could not be removed/);
  assert.match(deletion, /GoMarket chat attachment cleanup failed after message deletion/);
});
