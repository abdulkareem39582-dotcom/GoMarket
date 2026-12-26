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
const defaultAclMigration = await readFile(
  new URL("../supabase/migrations/20261226003913_restrict_public_default_ddl_privileges.sql", import.meta.url),
  "utf8",
);
const normalizedProbe = probe.replace(/\s+/g, " ").toLowerCase();
const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();
const normalizedDefaultAclMigration = defaultAclMigration.replace(/\s+/g, " ").toLowerCase();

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

test("read-only ACL probe checks postgres public-schema default privileges", () => {
  assert.ok(normalizedProbe.includes("from pg_default_acl"));
  assert.ok(normalizedProbe.includes("d.defaclrole = 'postgres'::regrole"));
  assert.ok(normalizedProbe.includes("a.grantee in ('anon'::regrole, 'authenticated'::regrole)"));
  for (const privilege of ["references", "trigger", "truncate", "maintain"]) {
    assert.ok(normalizedProbe.includes("'" + privilege + "'"));
  }
});

test("default ACL migration removes browser DDL defaults and preserves CRUD/service-role defaults", () => {
  assert.ok(normalizedDefaultAclMigration.includes("alter default privileges for role postgres in schema public"));
  assert.ok(normalizedDefaultAclMigration.includes("revoke references, trigger, truncate, maintain on tables"));
  assert.ok(normalizedDefaultAclMigration.includes("from anon, authenticated"));
  assert.ok(normalizedDefaultAclMigration.includes("create table"));
  assert.ok(normalizedDefaultAclMigration.includes("drop table"));
  assert.ok(normalizedDefaultAclMigration.includes("has_table_privilege('service_role'"));
  assert.ok(normalizedDefaultAclMigration.includes("rollback"));
});
