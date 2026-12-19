import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("contact details table grants match authenticated-only least privilege", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261219025803_restrict_contact_details_table_grants.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /revoke all privileges on table public\.user_contact_details from anon, authenticated/i);
  assert.match(sql, /grant select, insert, update, delete on table public\.user_contact_details to authenticated/i);
});
