import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin membership is read-only to browser roles and preserves service-role access", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219013000_admin_users_read_only_browser_grants.sql", import.meta.url),
    "utf8",
  );
  const normalized = sql.replace(/\s+/g, " ").toLowerCase();
  assert.match(normalized, /alter table public\.admin_users enable row level security/);
  assert.match(normalized, /revoke all privileges on table public\.admin_users from public, anon, authenticated/);
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /revoke all \(%i\) on table public\.admin_users/);
  assert.match(normalized, /grant select on table public\.admin_users to authenticated/);
  assert.doesNotMatch(normalized, /grant (?:insert|update|delete|all privileges).*admin_users/);
});
