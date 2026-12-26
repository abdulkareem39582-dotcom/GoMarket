import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219153000_listings_least_privilege.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("anonymous roles cannot mutate or administer listings", () => {
  assert.ok(normalized.includes("revoke insert, update, delete, truncate, references, trigger, maintain on table public.listings from public, anon;"));
});

test("authenticated sellers retain CRUD but not table maintenance privileges", () => {
  const revoke = normalized.match(/revoke ([^;]+) on table public\.listings from authenticated;/)?.[1] || "";
  for (const privilege of ["truncate", "references", "trigger", "maintain"]) assert.ok(revoke.includes(privilege));
  for (const privilege of ["insert", "update", "delete"]) assert.equal(revoke.includes(privilege), false);
});

test("column-level grants are removed for anonymous roles and authenticated REFERENCES", () => {
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("grantee in ('public', 'anon')"));
  assert.ok(normalized.includes("grantee = 'authenticated' and privilege_type = 'references'"));
  assert.ok(normalized.includes("revoke %s (%i) on table public.listings from %s"));
});
