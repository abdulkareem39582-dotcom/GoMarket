import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215140000_blocked_conversation_visibility.sql", import.meta.url),
  "utf8",
);

test("conversation visibility requires participant status and no block in either direction", () => {
  assert.match(migration, /drop policy if exists "participants can view conversations"/i);
  assert.match(migration, /create policy "unblocked participants can view conversations"/i);
  assert.match(migration, /auth\.uid\(\) = buyer_id or auth\.uid\(\) = seller_id/i);
  assert.match(migration, /not exists\s*\([\s\S]*from public\.user_blocks b/i);
  assert.match(migration, /b\.blocker_id = conversations\.buyer_id and b\.blocked_id = conversations\.seller_id/i);
  assert.match(migration, /b\.blocker_id = conversations\.seller_id and b\.blocked_id = conversations\.buyer_id/i);
});
