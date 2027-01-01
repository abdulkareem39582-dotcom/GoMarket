import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227210000_restrict_favorites_and_listing_view_grants.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("favorites retain authenticated reads/deletes and narrowly scoped inserts", () => {
  assert.match(normalized, /revoke all on table public\.favorites from public, anon, authenticated/);
  assert.match(normalized, /grant select, delete on table public\.favorites to authenticated/);
  assert.match(normalized, /grant insert \(user_id, listing_id\) on table public\.favorites to authenticated/);
  assert.match(normalized, /table_name = 'favorites' and privilege_type in \('insert', 'update'\)/);
});

test("listing views remain insertable by visitors and expose only listing IDs to sellers", () => {
  assert.match(normalized, /revoke all on table public\.listing_views from public, anon, authenticated/);
  assert.match(normalized, /grant insert \(listing_id, visitor_key\) on table public\.listing_views to anon, authenticated/);
  assert.match(normalized, /grant select \(listing_id\) on table public\.listing_views to authenticated/);
  assert.doesNotMatch(normalized, /grant select on table public\.listing_views to authenticated/);
  assert.match(normalized, /privilege_type = 'select'/);
  assert.match(normalized, /table_name = 'listing_views'/);
});

test("legacy column-level INSERT/UPDATE and anonymous SELECT grants are explicitly revoked", () => {
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /privilege_type in \('insert', 'update'\)/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.%i from public/);
  assert.match(normalized, /revoke %s \(%i\) on table public\.%i from %i/);
});

test("migration preserves RLS policies and application data", () => {
  assert.doesNotMatch(normalized, /^(?:begin|commit|rollback)\s*;/im);
  assert.doesNotMatch(normalized, /drop policy|create policy|alter table public\.(favorites|listing_views)/);
  assert.doesNotMatch(normalized, /insert into public\.(favorites|listing_views)|update public\.(favorites|listing_views)|delete from public\.(favorites|listing_views)/);
});

test("narrow INSERT grants are applied after all legacy column grants are revoked", () => {
  const cleanupEnd = normalized.indexOf("$block$;");
  const favoritesGrant = normalized.indexOf("grant insert (user_id, listing_id)");
  const viewsGrant = normalized.indexOf("grant insert (listing_id, visitor_key)");
  assert.ok(cleanupEnd >= 0 && favoritesGrant > cleanupEnd && viewsGrant > cleanupEnd);
});

test("seller listing-view reads expose only listing IDs, never visitor keys or timestamps", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /from\("listing_views"\)\.select\("listing_id"\)/);
  assert.match(normalized, /grant select \(listing_id\) on table public\.listing_views to authenticated/);
  assert.match(normalized, /privilege_type = 'select'/);
});
