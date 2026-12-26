import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const probe = await readFile(
  new URL("../supabase/verify-user-owned-table-acls.readonly.sql", import.meta.url),
  "utf8",
);
const normalized = probe.replace(/\\s+/g, " ").toLowerCase();

test("read-only ACL probe covers both user-owned tables and all browser DDL privileges", () => {
  assert.match(normalized, /values \\('user_blocks'::text\\), \\('user_notifications'::text\\)/);
  for (const privilege of ["truncate", "references", "trigger", "maintain"]) {
    assert.ok(normalized.includes("'" + privilege + "'::text"));
  }
  assert.ok(normalized.includes("has_table_privilege"));
  assert.ok(normalized.includes("not has_table_privilege"));
  assert.ok(normalized.includes("role_name in ('anon', 'authenticated')"));
  assert.ok(normalized.includes("no data or schema is modified"));
});
