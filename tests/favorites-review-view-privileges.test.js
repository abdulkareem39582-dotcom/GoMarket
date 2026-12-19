import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219012055_restrict_favorites_views_reviews_grants.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("favorites are private and only authenticated users can select, insert and delete", () => {
  assert.match(normalized, /revoke all on table public\.favorites from anon, authenticated/);
  assert.match(normalized, /grant select, insert, delete on table public\.favorites to authenticated/);
});

test("listing views permit public inserts but not public reads or mutations", () => {
  assert.match(normalized, /revoke all on table public\.listing_views from anon, authenticated/);
  assert.match(normalized, /grant insert on table public\.listing_views to anon, authenticated/);
  assert.match(normalized, /grant select on table public\.listing_views to authenticated/);
});

test("seller reviews are public-read and authenticated-insert only", () => {
  assert.match(normalized, /revoke all on table public\.seller_reviews from anon, authenticated/);
  assert.match(normalized, /grant select on table public\.seller_reviews to anon, authenticated/);
  assert.match(normalized, /grant insert on table public\.seller_reviews to authenticated/);
});
