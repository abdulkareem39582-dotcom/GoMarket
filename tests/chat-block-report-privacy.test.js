import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("chat blocking distinguishes my block from the other user's block", () => {
  assert.ok(source.includes("const blockedByMe = selected ? blockedPairs.some"));
  assert.ok(source.includes("const blockedByOther = selected ? blockedPairs.some"));
  assert.ok(source.includes('t("Unblock user")'));
  assert.ok(source.includes('t("This user has blocked you")'));
});

test("unblocking deletes only the current user's block relationship", () => {
  assert.ok(source.includes('.eq("blocker_id", blockerId)'));
  assert.ok(source.includes('.eq("blocked_id", targetUserId)'));
  assert.ok(source.includes("current => current.filter(row =>"));
  assert.ok(source.includes("row.blocker_id === blockerId && row.blocked_id === targetUserId"));
});

test("reports reject self-reporting and enforce the database reason length", () => {
  assert.ok(source.includes("selected.otherUserId === user.id"));
  assert.ok(source.includes("cleanReason.length < 3 || cleanReason.length > 1000"));
  assert.ok(source.includes("reported_user_id: reportedUserId"));
});

test("blocked conversations cannot send text or voice messages", () => {
  assert.ok(source.includes("|| blocked) return"));
  assert.ok(source.includes("disabled={blocked||voiceBusy"));
  assert.ok(source.includes("disabled={sending||blocked"));
});

test("contact details remain behind an explicit user action", () => {
  assert.ok(source.includes('showContactDetails&&<div className="contact-card"'));
  assert.ok(source.includes("View contact details"));
});

test("blocked users remain manageable after a blocked conversation leaves the inbox", () => {
  assert.ok(source.includes('.select("blocker_id,blocked_id")'));
  assert.ok(source.includes("const blockedIds = rows.filter(row => row.blocker_id === ownerId)"));
  assert.ok(source.includes("People you blocked"));
  assert.ok(source.includes("onClick={()=>unblockUser(person.id)}"));
});

test("contact privacy fetches only the selected unblocked participant", () => {
  assert.ok(source.includes("const blocked = blockedByMe || blockedByOther;"));
  assert.ok(source.includes("if (!blockRelationshipsLoaded || !otherParticipantId || otherParticipantId === user.id || blocked)"));
  assert.ok(source.includes("}, [otherParticipantId, user.id, blocked, blockRelationshipsLoaded]);"));
  assert.ok(source.includes("setShowContactDetails(false);"));
  assert.ok(source.includes("setShowContactEditor(false);"));
  assert.ok(source.includes("data.user_id === otherParticipantId && data.user_id !== accountId"));
});

test("inbox loading never bulk-fetches other users' private contact records", () => {
  const start = source.indexOf("async function loadConversations");
  const end = source.indexOf("\n  useEffect(() => { loadConversations();", start);
  const loader = source.slice(start, end);
  assert.ok(!loader.includes('.in("user_id", userIds)'));
  assert.ok(loader.includes('.eq("user_id", ownerId).maybeSingle()'));
  assert.ok(loader.includes("setMyContact(ownContact ||"));
});

test("blocking immediately clears previously loaded contact details and editor state", () => {
  const start = source.indexOf("async function blockUser()");
  const end = source.indexOf("\n  async function unblockUser", start);
  const block = source.slice(start, end);
  assert.ok(block.includes("setOtherContact(null)"));
  assert.ok(block.includes("setShowContactDetails(false)"));
  assert.ok(block.includes("setShowContactEditor(false)"));
});

test("blocked-users manager has an accessible header toggle", () => {
  assert.ok(source.includes("setShowBlockedUsers(value=>!value)"));
  assert.ok(source.includes("aria-expanded={showBlockedUsers}"));
  assert.ok(source.includes('aria-controls="messages-blocked-users-panel"'));
  assert.ok(source.includes('id="messages-blocked-users-panel"'));
});

test("private contact lookup waits until block relationships have loaded", () => {
  const stateIndex = source.indexOf("const [blockRelationshipsLoaded, setBlockRelationshipsLoaded] = useState(false)");
  const loaderIndex = source.indexOf("setBlockRelationshipsLoaded(true)");
  const contactEffectIndex = source.indexOf("if (!blockRelationshipsLoaded || !otherParticipantId");
  assert.ok(stateIndex >= 0);
  assert.ok(loaderIndex > stateIndex);
  assert.ok(contactEffectIndex > loaderIndex);
  assert.ok(source.includes("}, [otherParticipantId, user.id, blocked, blockRelationshipsLoaded]);"));
  const blockLoader = source.slice(source.indexOf("async function loadBlockRelationships"), source.indexOf("useEffect(() => { loadBlockRelationships();"));
  assert.ok(blockLoader.indexOf("if (blockError)") < blockLoader.indexOf("setBlockRelationshipsLoaded(true)"));
});

test("block relationships refresh in realtime when either participant changes a block", () => {
  const channelStart = source.indexOf('supabase.channel("gomarket-inbox-updates-" + user.id)');
  const channelEnd = source.indexOf(".subscribe();", channelStart);
  const channel = source.slice(channelStart, channelEnd);
  assert.ok(channel.includes('table: "user_blocks"'));
  assert.ok(channel.includes('payload.eventType === "DELETE" ? payload.old : payload.new'));
  assert.ok(channel.includes("changed?.blocker_id === user.id || changed?.blocked_id === user.id"));
  assert.ok(channel.includes("void loadBlockRelationships()"));
});


test("private contact responses cannot cross an account or conversation switch", () => {
  const contactStart = source.indexOf("async function loadOtherContact");
  const start = source.lastIndexOf("useEffect(() => {", contactStart);
  const end = source.indexOf("}, [otherParticipantId, user.id, blocked, blockRelationshipsLoaded]);", start);
  const effect = source.slice(start, end);
  assert.ok(effect.includes("const accountId = user.id;"));
  assert.ok(effect.includes("const conversationId = selectedId;"));
  assert.ok(effect.includes("currentUserIdRef.current === accountId"));
  assert.ok(effect.includes("selectedIdRef.current === conversationId"));
  assert.ok(effect.includes("if (!isCurrentContactRequest()) return;"));
  assert.ok(effect.includes("data.user_id !== accountId"));
});
