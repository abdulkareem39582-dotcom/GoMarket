import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("chat contact details are fetched only for the selected, unblocked participant", () => {
  const start = messages.indexOf("  // Fetch private contact details only for the selected, unblocked chat.");
  const end = messages.indexOf("\n\n  async function sendMessage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const effect = messages.slice(start, end);
  assert.ok(effect.includes("!blockRelationshipsLoaded"));
  assert.ok(effect.includes("!otherParticipantId || otherParticipantId === user.id || blocked"));
  assert.ok(effect.includes('.eq("user_id", otherParticipantId)'));
  assert.ok(effect.includes("data && data.user_id === otherParticipantId && data.user_id !== user.id ? data : null"));
  assert.ok(effect.includes("[otherParticipantId, user.id, blocked, blockRelationshipsLoaded]"));
});

test("inbox never bulk-fetches other participants' private contact details", () => {
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.ok(inbox.includes('.eq("user_id", user.id).maybeSingle()'));
  assert.equal(inbox.includes('.in("user_id", userIds)'), false);
});

test("chat inbox paginates conversations, messages and block relationships", () => {
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.ok(inbox.includes("const pageSize = 500"));
  assert.ok(inbox.includes(".range(offset, offset + pageSize - 1)"));
  assert.ok(inbox.includes("listingIds.slice(index, index + 100)"));
  assert.ok(inbox.includes("userIds.slice(index, index + 100)"));
  assert.ok(inbox.includes("ids.slice(index, index + 100)"));
  assert.ok(inbox.includes("setBlockRelationshipsLoaded(true)"));
  assert.ok(inbox.includes("setBlockRelationshipsLoaded(false)"));
});

test("contact access is cleared if inbox block-state refresh fails", () => {
  const start = messages.indexOf("async function loadConversations({ silent = false } = {})");
  const end = messages.indexOf("\n  useEffect(() => { loadConversations(); }, [user.id]);", start);
  const inbox = messages.slice(start, end);
  assert.ok(inbox.includes("catch (conversationError)"));
  assert.ok(inbox.includes("setBlockRelationshipsLoaded(false)"));
  assert.ok(inbox.includes("setOtherContact(null)"));
});

test("block relationship realtime changes immediately hide contact details and refresh inbox state", () => {
  assert.ok(messages.includes('table: "user_blocks"'));
  assert.ok(messages.includes("setBlockRelationshipsLoaded(false);"));
  assert.ok(messages.includes("setOtherContact(null);"));
  assert.ok(messages.includes("setShowContactDetails(false);"));
  assert.ok(messages.includes("void loadConversations({ silent: true });"));
});

test("photo attachment control is disabled when the conversation is blocked", () => {
  assert.match(messages, /className="chat-photo-picker"[^\n]*<input type="file"[^\n]*disabled=\{blocked\}/);
});
