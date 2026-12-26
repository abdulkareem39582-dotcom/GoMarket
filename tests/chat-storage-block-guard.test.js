import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219031000_block_chat_attachment_uploads_after_either_side_blocks.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("chat audio and photo storage uploads require an unblocked conversation participant", () => {
  for (const bucket of ["chat-audio", "chat-photos"]) {
    const start = normalized.indexOf("bucket_id = '" + bucket + "'");
    assert.notEqual(start, -1, bucket + " upload policy exists");
    const policyStart = normalized.lastIndexOf("create policy", start);
    const policyEnd = normalized.indexOf(");", start);
    const policy = normalized.slice(policyStart, policyEnd);
    assert.ok(policy.includes("storage.foldername(name)"));
    assert.ok(policy.includes("public.conversations"));
    assert.ok(policy.includes("public.user_blocks"));
    assert.ok(policy.includes("not exists"));
    assert.ok(policy.includes("blocker_id = c.buyer_id"));
    assert.ok(policy.includes("blocker_id = c.seller_id"));
  }
});

test("chat attachment upload policies remain authenticated and conversation-folder scoped", () => {
  assert.equal(normalized.split("for insert to authenticated").length - 1, 2);
  assert.equal(normalized.split("c.id::text = (storage.foldername(name))[2]").length - 1, 2);
});

test("a block revokes the other participant's private contact-detail access", () => {
  assert.ok(normalized.includes('drop policy if exists "owners and chat participants can view contact details"'));
  assert.ok(normalized.includes('create policy "owners and unblocked chat participants can view contact details"'));
  const start = normalized.indexOf('create policy "owners and unblocked chat participants can view contact details"');
  const policy = normalized.slice(start, normalized.indexOf(");", start));
  assert.ok(policy.includes("user_id = (select auth.uid())"));
  assert.ok(policy.includes("public.conversations"));
  assert.ok(policy.includes("public.user_blocks"));
  assert.ok(policy.includes("not exists"));
});
