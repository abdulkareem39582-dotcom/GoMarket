import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215090000_listings_least_privilege.sql", import.meta.url),
  "utf8",
);
const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();

test("anonymous listing access is read-only", () => {
  assert.ok(normalizedMigration.includes(
    "revoke insert, update, delete, truncate, references, trigger, maintain on table public.listings from public, anon;"
  ));
});

test("authenticated sellers keep CRUD but cannot perform table maintenance", () => {
  const authenticatedRevoke = normalizedMigration.match(/revoke ([^;]+) from authenticated;/)?.[1] ?? "";
  assert.match(authenticatedRevoke, /truncate/);
  assert.match(authenticatedRevoke, /references/);
  assert.match(authenticatedRevoke, /trigger/);
  assert.match(authenticatedRevoke, /maintain/);
  assert.doesNotMatch(authenticatedRevoke, /insert|update|delete/);
});

test("anonymous column grants and unnecessary authenticated REFERENCES grants are revoked", () => {
  assert.match(normalizedMigration, /information_schema\.column_privileges/);
  assert.match(normalizedMigration, /grantee in \('public', 'anon'\)/);
  assert.match(normalizedMigration, /grantee = 'authenticated' and privilege_type = 'references'/);
  assert.match(normalizedMigration, /revoke %s \(%i\) on table public\.listings from %s/);
});
