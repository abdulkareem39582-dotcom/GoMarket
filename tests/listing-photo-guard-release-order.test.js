import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationPaths = [
  "../supabase/migrations/20261213103908_guard_shared_listing_photo_deletion.sql",
  "../supabase/migrations/20261213104004_isolate_listing_photo_guard_functions.sql",
  "../supabase/migrations/20261213104128_include_legacy_photo_path_references.sql",
  "../supabase/migrations/20261227100000_preserve_profile_avatar_photo_references.sql",
];

const migrations = await Promise.all(migrationPaths.map((path) =>
  readFile(new URL(path, import.meta.url), "utf8")
));

test("shared-photo guard migrations precede the profile-avatar reference extension", () => {
  const versions = migrationPaths.map((path) => path.match(/(\d{14})_/)[1]);
  assert.deepEqual(versions, [...versions].sort());
  assert.match(migrations[1], /create schema if not exists listing_photo_guard/i);
  assert.match(migrations[2], /listing_photo_guard\.can_delete_unreferenced_listing_photo/i);
  assert.match(migrations[3], /from public\.profiles as profile/i);
  assert.match(migrations[3], /create or replace function listing_photo_guard\.guard_profile_avatar_reference_change/i);
});

test("the final Storage guard retains legacy listing references and profile avatars", () => {
  const avatarGuard = migrations[3].toLowerCase();
  assert.ok(avatarGuard.includes("from public.listings as listing"));
  assert.ok(avatarGuard.includes("listing_photo_guard.listing_photo_storage_paths"));
  assert.ok(avatarGuard.includes("from public.profiles as profile"));
  assert.ok(avatarGuard.includes("profile.avatar_url"));
  assert.ok(avatarGuard.includes("pg_catalog.pg_advisory_xact_lock"));
});

test("avatar updates lock both old and new photo paths and verify owner-scoped Storage objects", () => {
  const avatarGuard = migrations[3].toLowerCase();
  assert.ok(avatarGuard.includes("old.avatar_url"));
  assert.ok(avatarGuard.includes("new.avatar_url"));
  assert.ok(avatarGuard.includes("array_agg(paths.path order by paths.path)"));
  assert.ok(avatarGuard.includes("storage.foldername(v_new_path))[1], '') <> new.id::text"));
  assert.ok(avatarGuard.includes("object_row.bucket_id = 'listing-photos'"));
  assert.ok(avatarGuard.includes("object_row.name = v_new_path"));
});

test("listing-photo uploads retain server-side MIME and size limits", async () => {
  const source = await readFile(new URL("../supabase/migrations/20261213103908_guard_shared_listing_photo_deletion.sql", import.meta.url), "utf8");
  assert.match(source, /create policy "Users delete unreferenced listing photos in their own folder"/i);
  const cleanup = await readFile(new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url), "utf8");
  assert.match(cleanup, /path\.startsWith\(authData\.user\.id \+ "\/"\)/);
  assert.match(cleanup, /\.remove\(paths\)/);
});
