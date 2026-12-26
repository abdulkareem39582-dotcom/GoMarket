import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Guard the inbox pagination and private-contact boundary on the combined branch.

test("chat inbox paginates conversations and batches listing and profile lookups", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadConversations({ silent = false } = {})");
  const end = source.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const fn = source.slice(start, end);
  assert.match(fn, /const pageSize = 500/);
  assert.match(fn, /\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(fn, /listingIds\.slice\(index, index \+ 100\)/);
  assert.match(fn, /userIds\.slice\(index, index \+ 100\)/);
  assert.match(fn, /conversationIds = ids\.slice\(index, index \+ 100\)/);
});

test("inbox previews find the latest message and count all unread messages separately", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadConversations({ silent = false } = {})");
  const end = source.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const fn = source.slice(start, end);
  assert.match(fn, /if \(!latest\.has\(message\.conversation_id\)\) latest\.set/);
  assert.match(fn, /\.is\("read_at", null\)/);
  assert.match(fn, /unread\.set\(message\.conversation_id/);
  assert.match(fn, /lastMessage: latest\.get\(row\.id\)/);
  assert.match(fn, /unreadCount: unread\.get\(row\.id\) \|\| 0/);
});

test("inbox data fetching never bulk-reads other participants' private contact details", async () => {
  const source = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadConversations({ silent = false } = {})");
  const end = source.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const fn = source.slice(start, end);
  assert.match(fn, /\.eq\("user_id", requestedUserId\)\.maybeSingle\(\)/);
  assert.doesNotMatch(fn, /userIds\.length \? supabase\.from\("user_contact_details"\)/);
});
