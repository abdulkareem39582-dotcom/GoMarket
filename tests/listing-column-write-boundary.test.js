import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const grantsMigration = await readFile(
  new URL("../supabase/migrations/20261227060000_secure_listing_moderation_and_column_grants.sql", import.meta.url),
  "utf8",
);
const normalize = (sql) => sql.replace(/\s+/g, " ").toLowerCase();

test("listing API writes are column-scoped and legacy column grants are revoked", () => {
  const sql = normalize(grantsMigration);
  assert.ok(sql.includes("revoke insert, update on table public.listings from public, anon, authenticated"));
  assert.ok(sql.includes("information_schema.column_privileges"));
  assert.ok(sql.includes("privilege_type in ('insert', 'update')"));
  assert.ok(sql.includes("grant insert ( user_id, title, price, currency, city, category, condition, description, photo_urls, details ) on table public.listings to authenticated"));
  assert.ok(sql.includes("grant update ( title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency ) on table public.listings to authenticated"));
});

test("listing identity and server timestamps are excluded from seller write grants", () => {
  const sql = normalize(grantsMigration);
  const insertGrant = sql.match(/grant insert \((.*?)\) on table public\.listings to authenticated/);
  const updateGrant = sql.match(/grant update \((.*?)\) on table public\.listings to authenticated/);
  assert.ok(insertGrant);
  assert.ok(updateGrant);
  for (const protectedColumn of ["id", "created_at", "updated_at", "expires_at"]) {
    assert.equal(insertGrant[1].split(",").map((x) => x.trim()).includes(protectedColumn), false);
  }
  for (const protectedColumn of ["id", "user_id", "created_at", "updated_at"]) {
    assert.equal(updateGrant[1].split(",").map((x) => x.trim()).includes(protectedColumn), false);
  }
});

test("moderation-hidden marker and arbitrary expiry writes remain database-guarded", () => {
  const sql = normalize(grantsMigration);
  assert.ok(sql.includes("create trigger listings_guard_moderation_hidden_state"));
  assert.ok(sql.includes("before insert or update of status, details on public.listings"));
  assert.ok(sql.includes("create trigger listings_guard_expiry_write"));
  assert.ok(sql.includes("new.expires_at := pg_catalog.now() + interval '30 days'"));
  assert.ok(sql.includes("revoke truncate, references, trigger, maintain on table public.listings from authenticated"));
});
