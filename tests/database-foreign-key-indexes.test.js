import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("database performance migration indexes uncovered foreign-key columns", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219025956_index_uncovered_foreign_keys.sql", import.meta.url),
    "utf8",
  );
  for (const [name, table, column] of [
    ["listing_promotions_reviewed_by_idx", "listing_promotions", "reviewed_by"],
    ["listing_promotions_seller_id_idx", "listing_promotions", "seller_id"],
    ["message_reactions_user_id_idx", "message_reactions", "user_id"],
    ["messages_reply_to_id_idx", "messages", "reply_to_id"],
    ["seller_verification_requests_reviewed_by_idx", "seller_verification_requests", "reviewed_by"],
    ["user_moderation_updated_by_idx", "user_moderation", "updated_by"],
    ["user_notifications_listing_id_idx", "user_notifications", "listing_id"]
  ]) {
    assert.match(sql, new RegExp("create index if not exists " + name + "\\s+on public\\." + table + " \\(" + column + "\\)", "i"));
  }
  assert.match(sql, /to_regclass\('public\.user_moderation_operation_locks'\)/i);
  assert.match(sql, /user_moderation_operation_locks_reconciliation_admin_id_idx/i);
  assert.match(sql, /where reconciliation_admin_id is not null/i);
});
