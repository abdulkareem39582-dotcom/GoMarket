import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("anonymous users have no table or column privileges on private notifications", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219030052_restrict_user_notifications_anon_grants.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /revoke all privileges \s+on table public\.user_notifications from anon/i);
  assert.match(sql, /revoke all privileges \(body, created_at, dedupe_key, id, listing_id, read_at, title, type, user_id\)\s+on table public\.user_notifications from anon/i);
});
