import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();
const start = normalized.indexOf("-- remove table-wide and legacy column-level client insert/update grants.");
const end = normalized.indexOf("-- consolidated from supabase/migrations/20261227070000_secure_seller_verification_request_writes.sql", start);
assert.ok(start >= 0 && end > start, "listing privilege section exists");
const listingPrivileges = normalized.slice(start, end);

test("listing client INSERT and UPDATE grants are reset before the narrow allowlists", () => {
  assert.match(listingPrivileges, /revoke insert, update on table public\.listings from public, anon, authenticated/);
  assert.match(listingPrivileges, /information_schema\.column_privileges/);
  assert.match(listingPrivileges, /table_name = 'listings'/);
  assert.match(listingPrivileges, /privilege_type in \('insert', 'update'\)/);
  assert.match(listingPrivileges, /revoke %s \(%i\) on table public\.listings/);
});

test("seller listing INSERT excludes identity, status, and lifecycle timestamps", () => {
  assert.match(listingPrivileges, /grant insert \( user_id, title, price, currency, city, category, condition, description, photo_urls, details \) on table public\.listings to authenticated/);
  assert.doesNotMatch(listingPrivileges, /grant insert \([^)]*\b(id|status|expires_at|created_at|updated_at)\b/);
});

test("seller listing UPDATE is limited to supported editable fields and guarded lifecycle fields", () => {
  assert.match(listingPrivileges, /grant update \( title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency \) on table public\.listings to authenticated/);
  assert.doesNotMatch(listingPrivileges, /grant update \([^)]*\b(id|user_id|created_at|updated_at)\b/);
  assert.match(listingPrivileges, /revoke truncate, references, trigger, maintain on table public\.listings from authenticated/);
});

test("expiry changes by authenticated users are replaced with a database-calculated renewal period", () => {
  assert.match(normalized, /create or replace function public\.guard_listing_expiry_write\(\)/);
  assert.match(normalized, /security invoker/);
  assert.match(normalized, /new\.expires_at := pg_catalog\.now\(\) \+ interval '30 days'/);
  assert.match(normalized, /before update of expires_at on public\.listings/);
});

test("the migration does not grant browser access to listing system identity fields", () => {
  assert.doesNotMatch(listingPrivileges, /grant (?:insert|update) \([^)]*\b(id|created_at|updated_at)\b/);
  assert.match(listingPrivileges, /revoke insert, update, delete, truncate, references, trigger, maintain on table public\.listings from public, anon/);
});
