import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("anonymous users have no table or column privileges on user block relationships", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219025949_restrict_user_blocks_anon_grants.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /revoke all privileges on table public\.user_blocks from anon/i);
  assert.match(sql, /revoke all privileges \(blocker_id, blocked_id, created_at\) on table public\.user_blocks from anon/i);
});
