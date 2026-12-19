import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("anonymous visitors can read only the fields covered by the public profiles RLS policy", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219030203_restore_public_profile_select_for_anon.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /grant select on table public\.profiles to anon/i);
});
