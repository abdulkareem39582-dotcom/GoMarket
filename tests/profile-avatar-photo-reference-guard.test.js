import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227100000_preserve_profile_avatar_photo_references.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("a listing photo cannot be deleted while a profile avatar references it", () => {
  assert.ok(normalized.includes("create or replace function listing_photo_guard.can_delete_unreferenced_listing_photo"));
  assert.ok(normalized.includes("from public.profiles as profile"));
  assert.ok(normalized.includes("profile.avatar_url"));
  assert.ok(normalized.includes("pg_catalog.strpos(coalesce(profile.avatar_url, ''), p_name) > 0"));
});

test("profile avatar changes serialize with photo deletion", () => {
  assert.ok(normalized.includes("create or replace function listing_photo_guard.guard_profile_avatar_reference_change"));
  assert.ok(normalized.includes("security definer"));
  assert.ok(normalized.includes("set search_path = ''"));
  assert.ok(normalized.includes("array_agg(paths.path order by paths.path)"));
  assert.ok(normalized.includes("pg_catalog.pg_advisory_xact_lock"));
  assert.ok(normalized.includes("old.avatar_url"));
  assert.ok(normalized.includes("new.avatar_url"));
});

test("new profile avatars must belong to the profile owner and exist in Storage", () => {
  assert.ok(normalized.includes("storage.foldername(v_new_path))[1], '') <> new.id::text"));
  assert.ok(normalized.includes("storage.objects as object_row"));
  assert.ok(normalized.includes("object_row.bucket_id = 'listing-photos'"));
  assert.ok(normalized.includes("object_row.name = v_new_path"));
  assert.ok(normalized.includes("before insert or update of avatar_url on public.profiles"));
});

test("profile avatar trigger helpers are not directly executable by API roles", () => {
  assert.ok(normalized.includes("revoke all on function listing_photo_guard.guard_profile_avatar_reference_change() from public, anon, authenticated, service_role"));
  assert.ok(normalized.includes("revoke all on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) from public, anon, authenticated, service_role"));
  assert.ok(normalized.includes("grant execute on function listing_photo_guard.can_delete_unreferenced_listing_photo(text, text) to authenticated"));
});
