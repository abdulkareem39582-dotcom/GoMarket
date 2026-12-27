import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("block and unblock handle rejected requests without stale-account UI updates", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const blockStart = source.indexOf("  async function blockUser()");
  const unblockStart = source.indexOf("\n  async function unblockUser", blockStart);
  const end = source.indexOf("\n  // Keep keyboard focus", unblockStart);
  assert.notEqual(blockStart, -1);
  assert.notEqual(unblockStart, -1);
  assert.notEqual(end, -1);
  const block = source.slice(blockStart, unblockStart);
  const unblock = source.slice(unblockStart, end);
  assert.match(block, /const requestedUserId = user\.id;/);
  assert.match(block, /currentUserIdRef\.current === requestedUserId/);
  assert.match(block, /catch \{\s*if \(isCurrentRequest\(\)\) setError\(/);
  assert.match(block, /blocker_id: requestedUserId, blocked_id: targetUserId/);
  assert.match(unblock, /const requestedUserId = user\.id;/);
  assert.match(unblock, /currentUserIdRef\.current === requestedUserId/);
  assert.match(unblock, /catch \{\s*if \(isCurrentAccount\(\)\) setError\(/);
  assert.match(unblock, /\.eq\("blocker_id", requestedUserId\)/);
});
