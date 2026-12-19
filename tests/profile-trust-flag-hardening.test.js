import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215120000_profile_trust_flag_hardening_current_main.sql", import.meta.url),
  "utf8",
);

test("browser roles can read public profile fields but cannot insert profiles or edit verification flags", () => {
  assert.match(migration, /revoke all privileges on table public\.profiles[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /information_schema\.column_privileges[\s\S]*table_name = 'profiles'[\s\S]*grantee in \('PUBLIC', 'anon', 'authenticated'\)/i);
  assert.match(migration, /revoke all \(%i\) on table public\.profiles from %i/i);
  assert.match(migration, /grant select \([\s\S]*identity_verified[\s\S]*\) on table public\.profiles to anon, authenticated/i);
  const updateColumns = migration.match(/grant update \(([^)]*)\)/i)?.[1] ?? "";
  assert.ok(updateColumns.includes("display_name"));
  assert.ok(updateColumns.includes("avatar_url"));
  assert.ok(updateColumns.includes("bio"));
  assert.ok(updateColumns.includes("location"));
  assert.doesNotMatch(updateColumns, /email_verified|phone_verified|identity_verified/i);
  assert.match(migration, /drop policy if exists "Users can insert their own profile" on public\.profiles/i);
  assert.doesNotMatch(migration, /grant insert/i);
});

test("email and phone trust flags are synchronized from Supabase Auth by protected triggers", () => {
  assert.match(migration, /create or replace function public\.sync_profile_email_verification\(\)[\s\S]*security definer[\s\S]*set search_path = ''/i);
  assert.match(migration, /new\.email_confirmed_at is not null/);
  assert.match(migration, /after update of email_confirmed_at on auth\.users/i);
  assert.match(migration, /after update of phone, phone_confirmed_at on auth\.users/i);
  assert.match(migration, /revoke all on function public\.sync_profile_email_verification\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /update public\.profiles p[\s\S]*from auth\.users u/i);
});
