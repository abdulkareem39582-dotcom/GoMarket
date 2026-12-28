import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227220000_restrict_conversation_and_message_insert_grants.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("conversations allow only participant reads and buyer-created conversation inserts", () => {
  assert.match(normalized, /revoke all on table public\.conversations from public, anon, authenticated/);
  assert.match(normalized, /grant select on table public\.conversations to authenticated/);
  assert.match(normalized, /grant insert \(buyer_id, listing_id, seller_id\) on table public\.conversations to authenticated/);
});

test("conversation identity, timestamps and all legacy column-level writes are revoked", () => {
  assert.match(normalized, /table_name = 'conversations' and privilege_type in \('update', 'insert'\)/);
  assert.match(normalized, /table_name = 'messages' and privilege_type = 'insert'/);
  assert.match(normalized, /information_schema\.column_privileges/);
});

test("message inserts exclude system id, creation time and client-supplied read receipts", () => {
  assert.match(normalized, /revoke insert on table public\.messages from public, anon, authenticated/);
  assert.match(normalized, /or \(table_name = 'messages' and privilege_type = 'insert'\)/);
  assert.match(normalized, /grant insert \(conversation_id, sender_id, body, image_url, audio_url, reply_to_id\) on table public\.messages to authenticated/);
});

test("existing message read receipts, message deletion and RLS policies are preserved", () => {
  assert.doesNotMatch(normalized, /revoke update on table public\.messages/);
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(normalized, /drop policy|create policy|delete on table public\.messages|revoke delete on table public\.messages/);
});

test("conversation and message INSERT allowlists are granted after legacy column cleanup", () => {
  const cleanupEnd = normalized.indexOf("$block$;");
  const conversationGrant = normalized.indexOf("grant insert (buyer_id, listing_id, seller_id)");
  const messageGrant = normalized.indexOf("grant insert (conversation_id, sender_id, body, image_url, audio_url, reply_to_id)");
  assert.ok(cleanupEnd >= 0 && conversationGrant > cleanupEnd && messageGrant > cleanupEnd);
});
