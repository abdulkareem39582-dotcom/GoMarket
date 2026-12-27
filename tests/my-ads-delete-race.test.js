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
  assert.match(handler, /\.eq\("id", item\.id\)\.eq\("user_id", ownerId\)/);
  assert.match(handler, /finally \{[\s\S]*listingDeleteInFlightRef\.current\.delete\(listingId\)/);
  assert.match(handler, /if \(currentUserIdRef\.current !== ownerId\) return/);
});

test("delete completion checks the current account rather than a captured user", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const currentUserIdRef = useRef\(user\?\.id \|\| null\)/);
  assert.match(source, /currentUserIdRef\.current = user\?\.id \|\| null/);
});

test("successful My Ads deletion attempts fail-closed shared-photo cleanup", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function deleteAd(item)");
  const end = source.indexOf("\n  async function toggleFavorite", start);
  const handler = source.slice(start, end);
  assert.match(handler, /getRemovedListingStoragePaths\(item\.photo_urls \|\| \[\], \[\], ownerId\)/);
  assert.match(handler, /cleanupRemovedListingPhotos\(\{[\s\S]*listingId: item\.id, updatedDetails: null, removedPaths: removedPhotoPaths/);
  assert.match(handler, /if \(cleanup\.error\) console\.warn/);
});
