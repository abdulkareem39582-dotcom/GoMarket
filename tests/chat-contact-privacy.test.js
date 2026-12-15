import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat contact details are fetched only for the selected, unblocked participant", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("  // Fetch private contact details only for the selected, unblocked chat.");
  const end = messages.indexOf("\\n\\n  async function sendMessage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = messages.slice(start, end);
  assert.match(effect, /!blockRelationshipsLoaded/);
  assert.match(effect, /!otherParticipantId \\|\\| otherParticipantId === user\\.id \\|\\| blocked/);
  assert.match(effect, /\\.eq\\("user_id", otherParticipantId\\)/);
  assert.match(effect, /data && data\\.user_id === otherParticipantId && data\\.user_id !== user\\.id \\? data : null/);
  assert.match(effect, /\\}, \\[otherParticipantId, user\\.id, blocked, blockRelationshipsLoaded\\]\\)/);
});

test("inbox never bulk-fetches other participants' private contact details", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.match(inbox, /\\.eq\\("user_id", user\\.id\\)\\.maybeSingle\\(\\)/);
  assert.doesNotMatch(inbox, /from\\("user_contact_details"\\)[\\s\\S]*?\\.in\\("user_id", userIds\\)/);
});

test("chat inbox paginates conversations, messages and block relationships", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.match(inbox, /const pageSize = 500/);
  assert.match(inbox, /\\.range\\(offset, offset \\+ pageSize - 1\\)/);
  assert.match(inbox, /listingIds\\.slice\\(index, index \\+ 100\\)/);
  assert.match(inbox, /userIds\\.slice\\(index, index \\+ 100\\)/);
  assert.match(inbox, /conversationIds = ids\\.slice\\(index, index \\+ 100\\)/);
  assert.match(inbox, /setBlockRelationshipsLoaded\\(true\\)/);
  assert.match(inbox, /setBlockRelationshipsLoaded\\(false\\)/);
});

test("contact access is cleared if inbox block-state refresh fails", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.match(inbox, /catch \\(conversationError\\)[\\s\\S]*setBlockRelationshipsLoaded\\(false\\)[\\s\\S]*setOtherContact\\(null\\)/);
});

test("photo attachment control is disabled when the conversation is blocked", async () => {
  const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
  assert.match(messages, /className="chat-photo-picker"[^\n]*<input type="file"[^\n]*disabled=\{blocked\}/);
});
