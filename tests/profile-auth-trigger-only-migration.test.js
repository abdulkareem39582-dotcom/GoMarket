import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227190000_restrict_profile_client_insert.sql", import.meta.url),
  "utf8",
);

test("profile creation is restricted to the trusted auth.users trigger", () => {
  assert.match(migration, /revoke insert, delete on table public\.profiles from public, anon, authenticated/i);
  assert.match(migration, /drop policy if exists "Users can insert their own profile" on public\.profiles/i);
  assert.match(migration, /information_schema\.column_privileges/);
  assert.match(migration, /privilege_type = 'INSERT'/);
  assert.match(migration, /revoke INSERT \(%I\) on table public\.profiles/);
});

test("the migration does not revoke supported profile read or update access", () => {
  assert.doesNotMatch(migration, /revoke\s+(select|update)\s+on table public\.profiles/i);\n  assert.match(migration, /revoke insert, delete on table public\.profiles from public, anon, authenticated/i);
  assert.doesNotMatch(migration, /drop policy if exists "Profiles are viewable by everyone"/i);
  assert.doesNotMatch(migration, /drop policy if exists "Users can update their own profile"/i);
});

test("the migration delegates transaction control to Supabase and does not modify profile rows or Auth triggers", () => {
  assert.doesNotMatch(migration, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(migration, /update\s+public\.profiles/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.profiles/i);
  assert.doesNotMatch(migration, /drop trigger/i);
});

test("browser profile INSERT is revoked only after the trusted signup trigger is verified", () => {
  const preflight = migration.indexOf("$profile_creation_preflight$;");
  const revoke = migration.indexOf("revoke insert, delete on table public.profiles");
  assert.ok(preflight >= 0 && revoke > preflight);
  assert.match(migration, /to_regprocedure\('public\.handle_new_user\(\)'\)/);
  assert.match(migration, /p\.prosecdef/);
  assert.match(migration, /owner_role\.rolname = 'postgres'/);
  assert.match(migration, /p\.proconfig @> array\['search_path=""'\]::text\[\]/);
  assert.match(migration, /p\.prosrc ilike '%insert into public\.profiles%'/);
  assert.match(migration, /t\.tgrelid = 'auth\.users'::regclass/);
  assert.match(migration, /t\.tgname = 'on_auth_user_created'/);
  assert.match(migration, /t\.tgenabled = 'O'/);
});
