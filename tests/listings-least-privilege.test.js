import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215090000_listings_least_privilege.sql", import.meta.url),
  "utf8",
);

test("anonymous listing access is read-only", () => {
  assert.match(migration, /revoke insert, update, delete, truncate, references, trigger, maintain[\\s\\S]*?from public, anon/i);
});

test("authenticated sellers keep CRUD but cannot perform table maintenance", () => {
  const authenticatedRevoke = migration.match(/revoke ([^;]+) from authenticated/i)?.[1] ?? "";
  assert.match(authenticatedRevoke, /truncate/i);
  assert.match(authenticatedRevoke, /references/i);
  assert.match(authenticatedRevoke, /trigger/i);
  assert.match(authenticatedRevoke, /maintain/i);
  assert.doesNotMatch(authenticatedRevoke, /insert|update|delete/i);
});
