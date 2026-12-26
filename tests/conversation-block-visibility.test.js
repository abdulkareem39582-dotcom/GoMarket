import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("conversation visibility requires participant status and no block in either direction", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261219150000_enforce_unblocked_conversation_visibility.sql", import.meta.url), "utf8");
  assert.match(migration, /drop policy if exists "participants can view conversations"/i);
  assert.match(migration, /create policy "unblocked participants can view conversations"/i);
  assert.match(migration, /\(\(select auth\.uid\(\)\) = buyer_id or \(select auth\.uid\(\)\) = seller_id\)/i);
  assert.doesNotMatch(migration, /\bauth\.uid\(\)\s*=\s*(buyer_id|seller_id)/i);
  assert.match(migration, /not exists\s*\([\s\S]*from public\.user_blocks b/i);
  assert.match(migration, /b\.blocker_id = conversations\.buyer_id and b\.blocked_id = conversations\.seller_id/i);
  assert.match(migration, /b\.blocker_id = conversations\.seller_id and b\.blocked_id = conversations\.buyer_id/i);
});
