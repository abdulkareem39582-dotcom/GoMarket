import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219152000_revoke_unused_conversation_write_grants.sql", import.meta.url),
  "utf8",
);

test("browser roles cannot update or delete conversation records directly", () => {
  assert.match(migration, /revoke update, delete on table public\.conversations\s+from public, anon, authenticated/i);
});

test("column-level UPDATE grants are revoked as well as table-level grants", () => {
  assert.match(migration, /information_schema\.column_privileges/);
  assert.match(migration, /table_name = 'conversations'/);
  assert.match(migration, /privilege_type = 'UPDATE'/);
  assert.match(migration, /revoke update \(%I\) on table public\.conversations/i);
});

test("service-role privileges are not changed", () => {
  assert.doesNotMatch(migration, /from service_role/i);
});
