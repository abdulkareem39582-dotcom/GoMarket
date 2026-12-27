import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql", import.meta.url),
  "utf8",
);

test("listing photo deletion checks every listing reference and preserves legacy paths", () => {
  assert.match(migration, /listing_photo_guard\.can_delete_unreferenced_listing_photo/);
  assert.match(migration, /listing_photo_guard\.listing_photo_storage_paths\(listing\.photo_urls, listing\.details\)/);
  assert.match(migration, /unnest\(coalesce\(listing\.photo_urls, array\[\]::text\[\]\)\)/);
  assert.match(migration, /strpos\(coalesce\(listing\.details, '\{\}'::jsonb\)::text, p_name\) > 0/);
});

test("profile avatar references prevent deletion and avatar writes are ownership-checked", () => {
  assert.match(migration, /from public\.profiles as profile/);
  assert.match(migration, /profile\.avatar_url/);
  assert.match(migration, /guard_profile_avatar_reference_change/);
  assert.match(migration, /A profile avatar must be stored in the profile owner folder/);
  assert.match(migration, /The profile avatar object is no longer available/);
  assert.match(migration, /before insert or update of avatar_url/);
});

test("listing writes, avatar writes and Storage deletion share advisory locks", () => {
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /listing-photos:'/);
  assert.match(migration, /before insert or update of photo_urls, details/);
  assert.match(migration, /before insert or update of avatar_url/);
});

test("Storage deletion remains owner-folder scoped and uses a narrow authenticated policy", () => {
  assert.match(migration, /coalesce\(\(storage\.foldername\(p_name\)\)\[1\], ''\) <> v_user_id::text/);
  assert.match(migration, /bucket_id = 'listing-photos'/);
  assert.match(migration, /to authenticated/);
  assert.match(migration, /grant execute on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\)\s+to authenticated/);
  assert.match(migration, /revoke all on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\)\s+from public, anon, authenticated, service_role/);
});

test("the migration uses a forward-only id and does not mutate listing or Storage data", () => {
  assert.match(migration, /begin;/);
  assert.match(migration, /commit;/);
  assert.doesNotMatch(migration, /delete\s+from\s+(public\.listings|storage\.objects)/i);
  assert.doesNotMatch(migration, /truncate\s+/i);
});
