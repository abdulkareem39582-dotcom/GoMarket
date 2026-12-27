import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("block and unblock actions remain scoped to the initiating account", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const blockStart = source.indexOf("  async function blockUser()");
  const blockEnd = source.indexOf("\n  async function unblockUser", blockStart);
  const unblockStart = blockEnd + 1;
  const unblockEnd = source.indexOf("\n  // Keep keyboard focus", unblockStart);
  assert.notEqual(blockStart, -1);
  assert.notEqual(blockEnd, -1);
  assert.notEqual(unblockEnd, -1);
  const block = source.slice(blockStart, blockEnd);
  const unblock = source.slice(unblockStart, unblockEnd);
  assert.match(block, /const requestedUserId = user\.id;/);
  assert.match(block, /const targetUserId = selected\?\.otherUserId;/);
  assert.match(block, /selectedIdRef\.current === conversationId/);
  assert.match(block, /\|\| !isCurrentRequest\(\)\) return;/);
  assert.match(block, /blocker_id: requestedUserId, blocked_id: targetUserId/);
  assert.match(block, /if \(!isCurrentRequest\(\)\) return;/);
  assert.match(unblock, /const requestedUserId = user\.id;/);
  assert.match(unblock, /currentUserIdRef\.current === requestedUserId/);
  assert.match(unblock, /\.eq\("blocker_id", requestedUserId\)/);
  assert.match(unblock, /if \(!isCurrentAccount\(\)\) return;/);
  assert.match(unblock, /void loadConversations\(\);/);
});
