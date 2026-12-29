import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227200000_restrict_user_moderation_browser_writes.sql", import.meta.url),
  "utf8",
);

test("browser roles cannot mutate user moderation records", () => {
  assert.match(migration, /revoke insert, update, delete, truncate, references, trigger, maintain\s+on table public\.user_moderation from public, anon, authenticated, service_role/i);
  assert.match(migration, /information_schema\.column_privileges/);
  assert.match(migration, /privilege_type in \('INSERT', 'UPDATE', 'REFERENCES'\)/);
  assert.match(migration, /revoke %s \(%I\) on table public\.user_moderation/);
});

test("authenticated admin read access is preserved for the existing RLS policy", () => {
  assert.match(migration, /grant select on table public\.user_moderation to authenticated/i);
  assert.doesNotMatch(migration, /revoke\s+select\s+on table public\.user_moderation/i);
});

test("migration does not alter moderation records or policies", () => {
  assert.doesNotMatch(migration, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(migration, /update\s+public\.user_moderation/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.user_moderation/i);
  assert.doesNotMatch(migration, /drop policy|create policy/i);
});

test("trusted server retains SELECT but cannot directly mutate moderation state", () => {
  assert.match(migration, /from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select on table public\.user_moderation to authenticated/i);
  assert.doesNotMatch(migration, /revoke\s+select\s+on table public\.user_moderation/i);
});
