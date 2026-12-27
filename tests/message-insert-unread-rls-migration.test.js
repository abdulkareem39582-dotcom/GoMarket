import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227250000_require_unread_message_insert.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("new messages must begin unread, matching the staging RLS invariant", () => {
  assert.match(normalized, /alter policy "participants can send messages as themselves" on public\.messages/);
  assert.match(normalized, /sender_id = \(select auth\.uid\(\)\) and read_at is null/);
  assert.match(normalized, /public\.conversations c/);
  assert.match(normalized, /public\.user_blocks b/);
});

test("the existing sender and unblocked-participant checks remain in the insert policy", () => {
  assert.match(normalized, /\(select auth\.uid\(\)\) = c\.buyer_id/);
  assert.match(normalized, /\(select auth\.uid\(\)\) = c\.seller_id/);
  assert.match(normalized, /b\.blocker_id = c\.buyer_id and b\.blocked_id = c\.seller_id/);
  assert.match(normalized, /b\.blocker_id = c\.seller_id and b\.blocked_id = c\.buyer_id/);
});

test("the migration changes only the policy check and leaves data and other policies intact", () => {
  assert.match(normalized, /begin;/);
  assert.match(normalized, /commit;/);
  assert.doesNotMatch(normalized, /create policy|drop policy|update public\.messages|delete from public\.messages/);
});
