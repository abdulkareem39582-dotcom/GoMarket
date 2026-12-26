import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("senders cannot forge a seen receipt when inserting a message", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261215172548_message_read_receipt_insert_guard.sql", import.meta.url), "utf8");
  assert.match(migration, /Participants can send messages as themselves/);
  assert.match(migration, /sender_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /read_at is null/i);
  assert.match(migration, /not exists \([\s\S]*?from public\.user_blocks/);
});
