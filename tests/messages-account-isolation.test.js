import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("inbox and block-list requests cannot write after the signed-in account changes", () => {
  assert.match(messages, /const currentUserIdRef = useRef\(user\.id\)/);
  assert.match(messages, /currentUserIdRef\.current = user\.id/);

  const inboxStart = messages.indexOf("async function loadConversations(");
  const inboxEnd = messages.indexOf("\n  useEffect(() => {\n    if (previousUserIdRef.current", inboxStart);
  assert.ok(inboxStart >= 0 && inboxEnd > inboxStart);
  const inbox = messages.slice(inboxStart, inboxEnd);
  assert.match(inbox, /const requestedUserId = user\.id/);
  assert.match(inbox, /currentUserIdRef\.current === requestedUserId/);
  assert.match(inbox, /buyer_id\.eq\.\$\{requestedUserId\}/);
  assert.match(inbox, /\.eq\("user_id", requestedUserId\)/);
  assert.ok((inbox.match(/if \(!isCurrentRequest\(\)\) return;/g) || []).length >= 5);

  const blocksStart = messages.indexOf("async function loadBlockRelationships()");
  const blocksEnd = messages.indexOf("\n  useEffect(() => { loadBlockRelationships();", blocksStart);
  assert.ok(blocksStart >= 0 && blocksEnd > blocksStart);
  const blocks = messages.slice(blocksStart, blocksEnd);
  assert.match(blocks, /const requestedUserId = user\.id/);
  assert.match(blocks, /const isCurrentAccount = \(\) => currentUserIdRef\.current === requestedUserId/);
  assert.equal((blocks.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length, 2);
  assert.doesNotMatch(blocks, /user\.id !== requestedUserId/);
});
