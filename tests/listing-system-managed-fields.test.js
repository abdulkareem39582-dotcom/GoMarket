import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getSellerPauseUpdate } from "../src/lib/my-ads-utils.js";

const migration = await readFile(
  new URL("../supabase/migrations/20261215110000_listing_system_managed_fields.sql", import.meta.url),
  "utf8",
);
const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();
const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("authenticated sellers cannot write listing identity or creation/update timestamps", () => {
  assert.match(normalizedMigration, /revoke insert, update on table public\.listings from authenticated/);
  assert.match(normalizedMigration, /grant insert \(user_id, title, price, currency, city, category, condition, description, photo_urls, details\) on table public\.listings to authenticated/);
  assert.match(normalizedMigration, /grant update \(title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency\) on table public\.listings to authenticated/);
  assert.match(normalizedMigration, /revoke insert \(id, created_at, updated_at, expires_at\) on table public\.listings from authenticated/);
  assert.match(normalizedMigration, /revoke update \(id, created_at, updated_at\) on table public\.listings from authenticated/);
});

test("database assigns expiry on activation and normalizes seller renewal requests", () => {
  assert.match(normalizedMigration, /new\.expires_at := pg_catalog\.now\(\) \+ interval '30 days'/);
  assert.match(normalizedMigration, /new\.expires_at is distinct from old\.expires_at/);
  assert.match(normalizedMigration, /create trigger listings_guard_expiry_write/);
});

test("renewal RPC is SECURITY INVOKER and remains owner-scoped by RLS", () => {
  assert.match(normalizedMigration, /security invoker/);
  assert.match(normalizedMigration, /user_id = actor_id/);
  assert.match(normalizedMigration, /revoke all on function public\.renew_listing\(uuid\) from public, anon/);
  assert.match(normalizedMigration, /grant execute on function public\.renew_listing\(uuid\) to authenticated/);
  assert.doesNotMatch(normalizedMigration, /security definer/);
});

test("seller pause and resume updates do not write expiry directly", () => {
  const activeListing = { status: "active", details: {} };
  const pauseUpdate = getSellerPauseUpdate(activeListing);
  assert.equal(pauseUpdate.status, "hidden");
  assert.equal(Object.hasOwn(pauseUpdate, "expires_at"), false);

  const pausedListing = {
    status: "hidden",
    details: { _sellerPaused: true, _sellerPauseModerationClear: true },
  };
  const resumeUpdate = getSellerPauseUpdate(pausedListing);
  assert.equal(resumeUpdate.status, "active");
  assert.equal(Object.hasOwn(resumeUpdate, "expires_at"), false);
});

test("browser listing flows use database-managed expiry and the renewal RPC", () => {
  assert.doesNotMatch(appSource, /expires_at\s*:/);
  assert.match(appSource, /rpc\("renew_listing", \{ p_listing_id: item\.id \}\)/);
});
