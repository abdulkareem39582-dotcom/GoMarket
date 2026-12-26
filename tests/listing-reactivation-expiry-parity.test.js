import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227143000_restore_listing_reactivation_expiry_policy.sql", import.meta.url),
  "utf8",
);
const normalize = (sql) => sql.replace(/\s+/g, " ").toLowerCase();

test("every listing reactivation receives a database-calculated 30-day expiry", () => {
  const sql = normalize(migration);
  assert.ok(sql.includes("new.status = 'active'"));
  assert.ok(sql.includes("(tg_op = 'insert' or old.status is distinct from 'active')"));
  assert.ok(sql.includes("new.expires_at := pg_catalog.now() + interval '30 days'"));
  assert.ok(sql.includes("before insert or update of status on public.listings"));
  assert.ok(sql.includes("alter function public.refresh_listing_expiry_on_reactivation() owner to postgres"));
  assert.ok(sql.includes("revoke all on function public.refresh_listing_expiry_on_reactivation() from public, anon, authenticated"));
});
