import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227060000_secure_listing_moderation_and_column_grants.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("listing moderation-hidden marker cannot be forged, removed, or reactivated by sellers", () => {
  assert.ok(normalized.includes("create or replace function public.guard_moderation_hidden_listing_state()"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("v_actor uuid := auth.uid()"));
  assert.ok(normalized.includes("from public.admin_users a where a.user_id = v_actor"));
  assert.ok(normalized.includes("new.status = 'active' or not v_is_moderation_hidden"));
  assert.ok(normalized.includes("v_is_moderation_hidden and not v_was_moderation_hidden"));
  assert.ok(normalized.includes("before insert or update of status, details on public.listings"));
});

test("seller expiry changes are replaced with a server-calculated renewal", () => {
  assert.ok(normalized.includes("create or replace function public.guard_listing_expiry_write()"));
  assert.ok(normalized.includes("security invoker"));
  assert.ok(normalized.includes("new.expires_at is distinct from old.expires_at"));
  assert.ok(normalized.includes("new.expires_at := pg_catalog.now() + interval '30 days'"));
  assert.ok(normalized.includes("before update of expires_at on public.listings"));
});

test("moderation guard allows trusted admin and server maintenance paths", () => {
  assert.ok(normalized.includes("if v_actor is null then return new; end if"));
  assert.ok(normalized.includes("if v_is_admin then return new; end if"));
  assert.ok(!normalized.includes("from public, anon, authenticated, service_role"));
});

test("listing writes remove all legacy table and column grants before least-privilege grants", () => {
  assert.ok(normalized.includes("revoke insert, update on table public.listings from public, anon, authenticated"));
  assert.ok(normalized.includes("information_schema.column_privileges"));
  assert.ok(normalized.includes("privilege_type in ('insert', 'update')"));
  assert.ok(normalized.includes("grant insert ( user_id, title, price, currency, city, category, condition, description, photo_urls, details ) on table public.listings to authenticated"));
  assert.ok(normalized.includes("grant update ( title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency ) on table public.listings to authenticated"));
  assert.doesNotMatch(normalized, /grant (?:insert|update) \([^)]*(?:\bid\b|created_at|updated_at)[^)]*\)/);
});

test("anonymous users cannot mutate listings and owner-scoped delete is preserved", () => {
  assert.ok(normalized.includes("revoke insert, update, delete, truncate, references, trigger, maintain on table public.listings from public, anon"));
  assert.ok(normalized.includes("revoke truncate, references, trigger, maintain on table public.listings from authenticated"));
  assert.doesNotMatch(normalized, /revoke delete on table public\.listings from authenticated/);
});
