import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("message sends are scoped to the signed-in sender and selected conversation", () => {
  assert.match(messages, /const conversationId = selectedId;[\s\S]*const senderId = user\.id;[\s\S]*const lockKey = `\$\{senderId\}:\$\{conversationId\}`/);
  assert.match(messages, /if \(\(!draftToSend\.trim\(\) && !photoToSend\) \|\| !conversationId \|\| sending \|\| blocked \|\| sendMessageInFlightRef\.current\.has\(lockKey\)\) return/);
  assert.match(messages, /supabase\.from\("messages"\)\.insert\(\{conversation_id: conversationId, sender_id: senderId/);
});

test("user reports reject self-reporting and bind the report to captured participants and conversation", () => {
  assert.match(messages, /async function reportUser\(\)\s*\{\s*if \(!selected\?\.otherUserId \|\| selected\.otherUserId === user\.id \|\| reportUserInFlightRef\.current\) return/);
  assert.match(messages, /const reporterId = user\.id;\s*const conversationId = selected\.id;\s*const reportedUserId = selected\.otherUserId/);
  assert.match(messages, /cleanReason\.length < 3 \|\| cleanReason\.length > 1000/);
  assert.match(messages, /if \(user\?\.id !== reporterId \|\| selectedIdRef\.current !== conversationId\) return;[\s\S]*supabase\.from\("user_reports"\)\.insert\(\{\s*reporter_id: reporterId,\s*reported_user_id: reportedUserId,\s*conversation_id: conversationId,\s*reason: cleanReason/);
});

test("blocking rejects self-blocking and revalidates account and conversation after confirmation", () => {
  assert.match(messages, /async function blockUser\(\)\s*\{\s*if \(!selected\?\.otherUserId \|\| selected\.otherUserId === user\.id \|\| blockedByMe \|\| blockUserInFlightRef\.current\) return/);
  assert.match(messages, /if \(user\?\.id !== blockerId \|\| selectedIdRef\.current !== conversationId\) return;\s*const \{ error: blockError \} = await supabase\.from\("user_blocks"\)\s*\.upsert\(\{ blocker_id: blockerId, blocked_id: blockedId \}/);
  assert.match(messages, /setOtherContact\(null\);\s*setShowContactDetails\(false\);\s*setShowContactEditor\(false\)/);
});

test("unblocking can delete only the current user's own block relationship", () => {
  assert.match(messages, /if \(!targetUserId \|\| unblockUserInFlightRef\.current \|\| !blockedPairs\.some\(row => row\.blocker_id === blockerId && row\.blocked_id === targetUserId\)\) return/);
  assert.match(messages, /supabase\.from\("user_blocks"\)\.delete\(\)\s*\.eq\("blocker_id", blockerId\)\s*\.eq\("blocked_id", targetUserId\)/);
});
