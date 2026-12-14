import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261215110000_guard_shared_listing_photo_deletion_current_main.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\\s+/g, " ").toLowerCase();

test("listing photo deletion is restricted to unreferenced objects in the caller's own folder", () => {
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /storage\.foldername\(p_name\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /from public\.listings as listing/);
  assert.match(migration, /listing_photo_guard\.listing_photo_storage_paths/);
  assert.match(migration, /strpos\(coalesce\(listing\.details/);
  assert.match(migration, /create policy "users delete unreferenced listing photos in their own folder"/i);
  assert.match(migration, /listing_photo_guard\.can_delete_unreferenced_listing_photo\(bucket_id, name\)/);
  assert.match(migration, /revoke all on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\) from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\) to authenticated/i);
  assert.ok(normalized.includes('drop policy if exists "users delete photos in their own folder" on storage.objects;'));
});

test("listing writes serialize photo attachment against Storage deletion", () => {
  assert.match(migration, /create trigger guard_listing_photo_reference_changes/i);
  assert.match(migration, /before insert or update of photo_urls, details/i);
  assert.match(migration, /hashtextextended\('listing-photos:' \|\| v_path, 0\)/);
});
