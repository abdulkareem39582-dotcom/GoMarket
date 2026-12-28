import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227190000_restrict_profile_client_insert.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("profile creation is removed from browser table-level INSERT privileges", () => {
  assert.match(normalized, /revoke insert, delete on table public\.profiles from public, anon, authenticated/);
});

test("legacy column-level INSERT grants are revoked for all browser roles", () => {
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /table_name = 'profiles'/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /grantee in \('public', 'anon', 'authenticated'\)/);
  assert.match(normalized, /revoke insert \(%i\) on table public\.profiles/);
});

test("the browser self-insert policy is removed while the migration delegates transaction control to Supabase", () => {
  assert.match(normalized, /drop policy if exists "users can insert their own profile" on public\.profiles/);
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
});
