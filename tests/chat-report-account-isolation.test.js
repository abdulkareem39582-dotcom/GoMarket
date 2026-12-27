import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("user and message reports remain bound to the initiating account and conversation", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const userStart = source.indexOf("  async function reportUser() {");
  const userEnd = source.indexOf("\n  async function reportMessage", userStart);
  const messageStart = userEnd + 1;
  const messageEnd = source.indexOf("\n  async function blockUser", messageStart);
  assert.notEqual(userStart, -1);
  assert.notEqual(userEnd, -1);
  assert.notEqual(messageEnd, -1);
  const userHandler = source.slice(userStart, userEnd);
  const messageHandler = source.slice(messageStart, messageEnd);
  for (const handler of [userHandler, messageHandler]) {
    assert.match(handler, /const requestedUserId = user\.id;/);
    assert.match(handler, /const conversationId = selected\?\.id;/);
    assert.match(handler, /currentUserIdRef\.current === requestedUserId/);
    assert.match(handler, /selectedIdRef\.current === conversationId/);
    assert.match(handler, /if \(!answer\?\.trim\(\) \|\| !isCurrentRequest\(\)\) return;|if \(reason === null \|\| !isCurrentRequest\(\)\) return;/);
    assert.match(handler, /if \(!isCurrentRequest\(\)\) return;/);
  }
  assert.match(userHandler, /reporter_id: requestedUserId/);
  assert.match(userHandler, /catch \{\s*if \(isCurrentRequest\(\)\) setError\(/);
  assert.match(messageHandler, /reporter_id: requestedUserId/);
  assert.match(messageHandler, /if \(isCurrentRequest\(\)\) setReportingMessageId\(null\);/);
});
