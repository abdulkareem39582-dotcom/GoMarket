import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215133000_revoke_unused_conversation_write_grants.sql", import.meta.url),
  "utf8",
);

test("browser roles cannot update or delete conversation records directly", () => {
  assert.match(migration, /revoke update, delete on table public\.conversations from public, anon, authenticated/i);
});
