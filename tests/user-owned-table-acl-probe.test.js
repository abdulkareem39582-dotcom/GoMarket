import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const probe = await readFile(
  new URL("../supabase/verify-user-owned-table-acls.readonly.sql", import.meta.url),
  "utf8",
);
const migration = await readFile(
  new URL("../supabase/migrations/20261226003419_revoke_excess_user_owned_table_privileges.sql", import.meta.url),
  "utf8",
);
const normalizedProbe = probe.replace(/\s+/g, " ").toLowerCase();
const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();

test("read-only ACL probe covers both user-owned tables and browser DDL privileges", () => {
  assert.ok(normalizedProbe.includes("values ('user_blocks'::text), ('user_notifications'::text)"));
  for (const privilege of ["truncate", "references", "trigger", "maintain"]) {
    assert.ok(normalizedProbe.includes("'" + privilege + "'::text"));
  }
  assert.ok(normalizedProbe.includes("has_table_privilege"));
  assert.ok(normalizedProbe.includes("not has_table_privilege"));
  assert.ok(normalizedProbe.includes("role_name in ('anon', 'authenticated')"));
});

test("read-only ACL probe detects column-level REFERENCES grants", () => {
  assert.ok(normalizedProbe.includes("information_schema.column_privileges"));
  assert.ok(normalizedProbe.includes("privilege_type = 'references'"));
  assert.ok(normalizedProbe.includes("grantee in ('anon', 'authenticated')"));
});

test("staging ACL migration revokes only excess authenticated privileges and preserves CRUD", () => {
  assert.ok(normalizedMigration.includes("revoke references, trigger, truncate, maintain"));
  assert.ok(normalizedMigration.includes("on table public.user_blocks, public.user_notifications"));
  assert.ok(normalizedMigration.includes("from authenticated"));
  assert.ok(normalizedMigration.includes("revoke references (blocker_id, blocked_id, created_at)"));
  assert.ok(normalizedMigration.includes("revoke references (body, created_at, dedupe_key, id, listing_id, read_at, title, type, user_id)"));
  for (const privilege of ["select", "insert", "update", "delete"]) {
    assert.ok(normalizedMigration.includes("has_table_privilege('authenticated'"));
    assert.ok(normalizedMigration.includes("'" + privilege + "'"));
  }
  assert.ok(normalizedMigration.includes("has_column_privilege"));
  assert.ok(normalizedMigration.includes("rollback"));
});
