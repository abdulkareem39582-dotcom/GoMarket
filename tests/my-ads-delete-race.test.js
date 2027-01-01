import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("My Ads deletion locks a listing synchronously and releases the lock", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const listingDeleteInFlightRef = useRef\(new Set\(\)\)/);
  const start = source.indexOf("async function deleteAd(item)");
  const end = source.indexOf("\n  async function toggleFavorite", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /listingDeleteInFlightRef\.current\.has\(listingId\)/);
  assert.match(handler, /listingDeleteInFlightRef\.current\.add\(listingId\)/);
  assert.match(handler, /\.eq\("id", item\.id\)\.eq\("user_id", ownerId\)[\s\S]*\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(handler, /if \(error \|\| !deletedListing\)/);
  assert.match(handler, /finally \{[\s\S]*listingDeleteInFlightRef\.current\.delete\(listingId\)/);
  assert.match(handler, /if \(currentUserIdRef\.current !== ownerId\) return/);
  assert.match(handler, /if \(currentUserIdRef\.current === ownerId\) setNotice\(ui\("Could not delete this ad\."\)\)/);
});

test("successful listing deletion attempts fail-closed cleanup of now-unreferenced photos", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function deleteAd(item)");
  const end = source.indexOf("\n  async function toggleFavorite", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  const deleteAt = handler.indexOf('.from("listings").delete()');
  const pathsAt = handler.indexOf("getListingStoragePaths(item, ownerId)");
  const cleanupAt = handler.indexOf("cleanupRemovedListingPhotos({");
  const stateAt = handler.indexOf("setMyAds((current) => current.filter");
  assert.ok(deleteAt >= 0 && pathsAt > deleteAt && cleanupAt > pathsAt && stateAt > cleanupAt);
  assert.match(handler, /listingId,\s*updatedDetails:\s*\{\},\s*removedPaths:\s*removedPhotoPaths/s);
  assert.match(handler, /if \(cleanupResult\.error\) \{[\s\S]*console\.warn/);
  assert.match(source, /getListingStoragePaths,.*cleanupRemovedListingPhotos/);
});

test("delete completion checks the current account rather than a captured user", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const currentUserIdRef = useRef\(user\?\.id \|\| null\)/);
  assert.match(source, /currentUserIdRef\.current = user\?\.id \|\| null/);
});
