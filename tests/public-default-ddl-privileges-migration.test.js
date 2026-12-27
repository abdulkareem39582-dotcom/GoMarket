import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227170000_restrict_public_default_ddl_privileges.sql", import.meta.url),
  "utf8",
);

test("future public tables created by postgres do not grant browser DDL privileges", () => {
  assert.match(migration, /alter default privileges for role postgres in schema public/i);
  assert.match(migration, /revoke references, trigger, truncate, maintain on tables\s+from anon, authenticated/i);
});

test("default browser CRUD grants are preserved for existing app flows", () => {
  for (const role of ["anon", "authenticated"]) {
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      assert.match(migration, new RegExp("has_table_privilege\\\\('" + role + "', v_probe, '" + privilege + "'\\\\)"));
    }
  }
});

test("service-role DDL privileges remain intact and are checked by a disposable probe", () => {
  for (const privilege of ["REFERENCES", "TRIGGER", "TRUNCATE", "MAINTAIN"]) {
    assert.match(migration, new RegExp("has_table_privilege\\\\('service_role', v_probe, '" + privilege + "'\\\\)"));
  }
  assert.match(migration, /execute 'drop table ' \|\| v_probe/);
});

test("probe is transaction-scoped and migration makes no persistent application-table changes", () => {
  assert.match(migration, /^\s*-- Public application tables/m);
  assert.match(migration, /create table ' \|\| v_probe/);
  assert.match(migration, /execute 'drop table ' \|\| v_probe/);
  assert.doesNotMatch(migration, /alter table public\.(?!__gomarket_default_acl_probe)/i);
});
