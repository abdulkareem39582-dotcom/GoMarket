import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215130000_admin_users_read_only_client_access.sql", import.meta.url),
  "utf8",
);

test("browser roles cannot mutate admin allowlist membership", () => {
  assert.match(migration, /revoke all privileges on table public\.admin_users from public, anon, authenticated/i);
  assert.match(migration, /grant select on table public\.admin_users to authenticated/i);
});

test("browser roles cannot mutate moderation state directly", () => {
  assert.match(migration, /revoke all privileges on table public\.user_moderation from public, anon, authenticated/i);
  assert.match(migration, /grant select on table public\.user_moderation to authenticated/i);
});
