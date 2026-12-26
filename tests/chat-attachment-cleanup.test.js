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
  const photoCleanup = deletion.indexOf('cleanupChatAttachmentWithToken("chat-photos"');
  const audioCleanup = deletion.indexOf('cleanupChatAttachmentWithToken("chat-audio"');
  assert.ok(rowDelete >= 0);
  assert.ok(photoCleanup === -1 || rowDelete < photoCleanup);
  assert.ok(audioCleanup === -1 || rowDelete < audioCleanup);
  assert.ok(deletion.indexOf("captureChatCleanupAccessToken()") < rowDelete);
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

test("message deletion cannot update a newly signed-in account after an awaited delete", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function deleteMessage(message)");
  const end = messages.indexOf("\n  async function saveContact", start);
  assert.ok(start >= 0 && end > start);
  const deletion = messages.slice(start, end);
  assert.match(deletion, /const requestedUserId = user\.id/);
  assert.match(deletion, /message\.sender_id!==requestedUserId/);
  const deleteAwait = deletion.indexOf(".maybeSingle()");
  const accountGuard = deletion.indexOf("if (currentUserIdRef.current !== requestedUserId) return;");
  const firstInboxWrite = deletion.indexOf("setMessages(current=>current.filter");
  const photoCleanup = deletion.indexOf('cleanupChatAttachmentWithToken("chat-photos"');
  const audioCleanup = deletion.indexOf('cleanupChatAttachmentWithToken("chat-audio"');
  assert.ok(deleteAwait >= 0 && accountGuard > 0 && accountGuard < deleteAwait);
  assert.ok(firstInboxWrite > deleteAwait);
  assert.ok(photoCleanup === -1 || photoCleanup > deleteAwait);
  assert.ok(audioCleanup === -1 || audioCleanup > deleteAwait);
  assert.match(deletion, /\.eq\("sender_id",requestedUserId\)/);
  assert.match(deletion, /if \(currentUserIdRef\.current !== requestedUserId\) return;/);
  assert.match(deletion, /if \(currentUserIdRef\.current === requestedUserId\) \{\s*setError/);
  assert.match(deletion, /if \(currentUserIdRef\.current === requestedUserId\) setDeletingMessageId\(null\)/);
});
