import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/Messages.jsx", import.meta.url), "utf8");

test("chat blocking distinguishes my block from the other user's block", () => {
  assert.match(source, /const blockedByMe = selected \\? blockedPairs\\.some/);
  assert.match(source, /const blockedByOther = selected \\? blockedPairs\\.some/);
  assert.match(source, /blockedByMe\\s*\\?\\s*<button[^>]*>\\{t\\("Unblock user"\\)\\}/s);
  assert.match(source, /blockedByOther\\s*\\?\\s*<button[^>]*disabled[^>]*>\\{t\\("This user has blocked you"\\)\\}/s);
});

test("unblocking deletes only the current user's block relationship", () => {
  assert.match(source, /from\\("user_blocks"\\)\\.delete\\(\\)\\s*\\.eq\\("blocker_id", user\\.id\\)\\s*\\.eq\\("blocked_id", targetUserId\\)/);
  assert.match(source, /current\\.filter\\(row =>\\s*!\\(row\\.blocker_id === user\\.id && row\\.blocked_id === targetUserId\\)/);
});

test("reports reject self-reporting and enforce the database reason length", () => {
  assert.match(source, /selected\\.otherUserId === user\\.id/);
  assert.match(source, /cleanReason\\.length < 3 \\|\\| cleanReason\\.length > 1000/);
  assert.match(source, /reported_user_id: selected\\.otherUserId/);
});

test("blocked conversations cannot send text or voice messages", () => {
  assert.match(source, /if \\((\\(!draft\\.trim\\(\\) && !photo\\) \\|\\| !selectedId \\|\\| sending \\|\\| blocked\\) return/);
  assert.match(source, /disabled=\\{blocked\\|\\|voiceBusy/);
  assert.match(source, /disabled=\\{sending\\|\\|blocked/);
});

test("contact details remain behind an explicit user action", () => {
  assert.match(source, /showContactDetails&&<div className="contact-card"/);
  assert.match(source, /View contact details/);
});

test("blocked users remain manageable after a blocked conversation leaves the inbox", () => {
  assert.match(source, /from\\("user_blocks"\\)\\s*\\.select\\("blocker_id,blocked_id"\\)\\s*\\.or\\(/);
  assert.match(source, /const blockedIds = rows\\.filter\\(row => row\\.blocker_id === user\\.id\\)/);
  assert.match(source, /People you blocked/);
  assert.match(source, /onClick=\\{\\(\\)=>unblockUser\\(person\\.id\\)\\}/);
});
