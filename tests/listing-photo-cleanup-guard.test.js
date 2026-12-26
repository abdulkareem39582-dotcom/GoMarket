import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing photo cleanup delegates deletion to the guarded Edge Function", async () => {
  const source = await readFile(new URL("../src/lib/my-ads-utils.js", import.meta.url), "utf8");
  assert.match(source, /functions\.invoke\("cleanup-listing-photos"/);
  assert.match(source, /listing_id: listingId, paths: orphanPaths/);
  assert.match(source, /listing_id: null, paths: orphanPaths/);
  assert.doesNotMatch(source, /storage\.from\("listing-photos"\)\.remove/);
  assert.match(source, /browser-side scan is only an optimization/);
});

test("Edge Function verifies identity, listing ownership, caller-scoped deletion, and explicit CORS origins", async () => {
  const source = await readFile(new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url), "utf8");
  assert.match(source, /Deno\.env\.get\("APP_ORIGINS"\)/);
  assert.match(source, /const primaryOrigin = \(Deno\.env\.get\("APP_ORIGIN"\) \|\| "https:\/\/go-market-one\.vercel\.app"\)\.trim\(\)/);
  assert.match(source, /primaryOrigin,[\s\S]*configuredOrigins\.split\(","\)/);
  assert.ok(source.includes('"http://localhost:5173"'), "allow the Vite development origin");
  assert.ok(source.includes('"http://127.0.0.1:5173"'), "allow the loopback Vite development origin");
  assert.match(source, /\.split\(","\)[\s\S]*\.trim\(\)/, "support a comma-separated exact-origin allowlist");
  assert.match(source, /"Vary": "Origin"/, "vary CORS responses by request origin");
  assert.match(source, /Access-Control-Allow-Origin": allowed/, "return an allowlisted origin only");
  assert.doesNotMatch(source, /Access-Control-Allow-Origin": "\*"/, "never allow every origin");
  assert.match(source, /if \(!origin\) return null/, "requests without an origin receive no CORS grant");
  assert.match(source, /admin\.auth\.getUser\(token\)/);
  assert.match(source, /\.eq\("id", listingId\)/);
  assert.match(source, /listing\.user_id !== authData\.user\.id/);
  assert.match(source, /path\.startsWith\(authData\.user\.id \+ "\/"\)/);
  assert.ok(source.includes(String.raw`path.includes("\\")`), "reject single backslash in object paths");
  assert.match(source, /global: \{ headers: \{ Authorization: authorization \} \}/);
  assert.match(source, /\.remove\(paths\)/);
  assert.match(source, /data: deletedObjects/);
  assert.match(source, /object\?\.name/);
  assert.match(source, /deleted_paths: deletedPaths/);
  assert.match(source, /retained_paths: retainedPaths/);
  assert.doesNotMatch(source, /deleted_paths: paths/);
  assert.doesNotMatch(source, /admin\.storage\.from\("listing-photos"\)\.remove/);
});

test("Storage deletion policy checks all listing references and serializes concurrent attaches", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261213103908_guard_shared_listing_photo_deletion.sql", import.meta.url), "utf8");
  assert.match(migration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(migration, /from public\.listings as listing[\s\S]*listing_photo_storage_paths/i);
  assert.match(migration, /pg_advisory_xact_lock[\s\S]*hashtextextended/i);
  assert.match(migration, /create trigger guard_listing_photo_reference_changes/i);
  assert.match(migration, /storage\.objects[\s\S]*bucket_id = 'listing-photos'/i);
  assert.match(migration, /grant execute on function public\.can_delete_unreferenced_listing_photo\(text, text\) to authenticated/i);
  assert.match(migration, /revoke all on function public\.can_delete_unreferenced_listing_photo\(text, text\) from public, anon, authenticated, service_role/i);
  assert.match(migration, /users delete photos in their own folder/i);
  assert.match(migration, /users delete unreferenced listing photos in their own folder/i);
});

test("SECURITY DEFINER photo guard functions are isolated from the exposed public schema", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261213104004_isolate_listing_photo_guard_functions.sql", import.meta.url), "utf8");
  assert.match(migration, /create schema if not exists listing_photo_guard/i);
  assert.match(migration, /grant usage on schema listing_photo_guard to authenticated/i);
  assert.match(migration, /listing_photo_guard\.can_delete_unreferenced_listing_photo/i);
  assert.match(migration, /revoke all on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\) from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function listing_photo_guard\.can_delete_unreferenced_listing_photo\(text, text\) to authenticated/i);
  assert.match(migration, /drop function public\.can_delete_unreferenced_listing_photo/i);
});

test("legacy raw photo paths inside listing details also prevent deletion", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261213104128_include_legacy_photo_path_references.sql", import.meta.url), "utf8");
  assert.match(migration, /strpos\(coalesce\(listing\.details, '\{\}'::jsonb\)::text, p_name\) > 0/i);
});

test("deleting a listing invokes guarded orphan cleanup only after the database delete succeeds", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function deleteAd(item)");
  const end = app.indexOf("\n  async function toggleFavorite", start);
  assert.ok(start >= 0 && end > start, "deleteAd handler should exist");
  const handler = app.slice(start, end);
  const deleteIndex = handler.indexOf('supabase.from("listings").delete()');
  const errorGuardIndex = handler.indexOf('if (error)');
  const cleanupIndex = handler.indexOf("cleanupUploadedListingPhotos");
  assert.ok(deleteIndex >= 0 && errorGuardIndex > deleteIndex && cleanupIndex > errorGuardIndex);
  assert.match(handler, //getRemovedListingStoragePaths\\\(item\\\.photo_urls \\\|\\\| \\\[\\\], \\\[\\\], requestedUserId\\\)/g/);
  assert.match(handler, /uploadedPaths: removedPhotoPaths/);
});
