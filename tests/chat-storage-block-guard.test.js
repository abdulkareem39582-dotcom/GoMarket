import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat audio and photo storage uploads require an unblocked conversation participant", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215173454_block_chat_attachment_uploads_align_production.sql", import.meta.url), "utf8");
  for (const bucket of ["chat-audio", "chat-photos"]) {
    const start = migration.indexOf(`bucket_id = '${bucket}'`);
    assert.notEqual(start, -1, `${bucket} upload policy exists`);
    const policyStart = migration.lastIndexOf("create policy", start);
    const policyEnd = migration.indexOf(");", start);
    const policy = migration.slice(policyStart, policyEnd);
    assert.match(policy, /storage\.foldername\(name\)/);
    assert.match(policy, /public\.conversations/);
    assert.match(policy, /public\.user_blocks/);
    assert.match(policy, /not exists/);
    assert.match(policy, /blocker_id = c\.buyer_id/);
    assert.match(policy, /blocker_id = c\.seller_id/);
  }
});

test("chat attachment upload policies remain authenticated and conversation-folder scoped", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215173454_block_chat_attachment_uploads_align_production.sql", import.meta.url), "utf8");
  assert.equal((migration.match(/for insert\s+to authenticated/g) || []).length, 2);
  assert.equal((migration.match(/c\.id::text = \(storage\.foldername\(name\)\)\[2\]/g) || []).length, 2);
});

test("a block revokes the other participant's private contact-detail access", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215173454_block_chat_attachment_uploads_align_production.sql", import.meta.url), "utf8");
  assert.match(migration, /drop policy if exists "Owners and chat participants can view contact details"/);
  assert.match(migration, /create policy "Owners and unblocked chat participants can view contact details"/);
  const start = migration.indexOf("create policy \"Owners and unblocked chat participants can view contact details\"");
  const policy = migration.slice(start, migration.indexOf(");", start));
  assert.match(policy, /user_id = \(select auth\.uid\(\)\)/);
  assert.match(policy, /public\.conversations/);
  assert.match(policy, /public\.user_blocks/);
  assert.match(policy, /not exists/);
});


test("block-aware contact policy migration is safe when the policy already exists", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215173454_block_chat_attachment_uploads_align_production.sql", import.meta.url), "utf8");
  assert.match(migration, /drop policy if exists "Owners and unblocked chat participants can view contact details"/);
});
