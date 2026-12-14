import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sourcePromise = readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("inbox conversation loading does not bulk-fetch private contact details", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function loadConversations()");
  const end = source.indexOf("\n  useEffect(() => { loadConversations();", start);
  const loader = source.slice(start, end);
  assert.doesNotMatch(loader, /from\("user_contact_details"\)/);
  assert.doesNotMatch(loader, /contactResult/);
  assert.match(loader, /setMyContact\(\{phone:"",whatsapp:"",contact_email:user\.email \|\| ""\}\)/);
});

test("only the selected conversation participant contact record is fetched", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("const visible = conversations.filter");
  const end = source.indexOf("\n  async function sendMessage(event)", start);
  const contactEffect = source.slice(start, end);
  assert.match(contactEffect, /\.eq\("user_id", otherParticipantId\)/);
  assert.match(contactEffect, /data\.user_id === otherParticipantId && data\.user_id !== user\.id/);
  assert.match(contactEffect, /if \(!otherParticipantId \|\| otherParticipantId === user\.id \|\| blocked\)/);
  assert.match(contactEffect, /\[otherParticipantId, user\.id, blocked\]/);
});

test("blocking hides contact details and closes the contact editor", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function blockUser()");
  const end = source.indexOf("\n  async function unblockUser", start);
  const block = source.slice(start, end);
  assert.match(block, /setOtherContact\(null\)/);
  assert.match(block, /setShowContactDetails\(false\)/);
  assert.match(block, /setShowContactEditor\(false\)/);
  assert.match(source, /Contact details are hidden while this user is blocked\./);
});

test("blocked conversations expose an unblock action and unblock only the current user's block", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function unblockUser()");
  const end = source.indexOf("\n  return <div className=\"messages-backdrop\">", start);
  const unblock = source.slice(start, end);
  assert.match(unblock, /\.delete\(\)\.eq\("blocker_id", user\.id\)\.eq\("blocked_id", selected\.otherUserId\)/);
  assert.match(unblock, /current\.filter\(pair => !\(pair\.blocker_id === user\.id && pair\.blocked_id === selected\.otherUserId\)\)/);
  assert.match(source, /blocked\s*\? <button type="button" onClick=\{\(\)=>\{void unblockUser\(\);setShowChatMenu\(false\);\}\}>\{t\("Unblock user"\)\}/);
});

test("chat reports are limited to a non-empty reason of at most 1000 characters", async () => {
  const source = await sourcePromise;
  const start = source.indexOf("async function reportUser()");
  const end = source.indexOf("\n  async function blockUser", start);
  const report = source.slice(start, end);
  assert.match(report, /selected\.otherUserId === user\.id/);
  assert.match(report, /String\(reason \|\| ""\)\.trim\(\)\.slice\(0, 1000\)/);
  assert.match(report, /reporter_id: user\.id/);
  assert.match(report, /reported_user_id: selected\.otherUserId/);
  assert.match(report, /conversation_id: selected\.id/);
});

test("message sending remains disabled client-side when either participant has blocked the other", async () => {
  const source = await sourcePromise;
  assert.match(source, /const blockedByMe = selected \\? blockedPairs\\.some/);
  assert.match(source, /const blockedByOther = selected \\? blockedPairs\\.some/);
  assert.match(source, /const blocked = blockedByMe \\|\\| blockedByOther/);
  assert.match(source, /if \(\(!draft\.trim\(\) && !photo\) \|\| !selectedId \|\| sending \|\| blocked\) return/);
  assert.match(source, /\.upsert\(\{ blocker_id: user\.id, blocked_id: selected\.otherUserId \}/);
});
