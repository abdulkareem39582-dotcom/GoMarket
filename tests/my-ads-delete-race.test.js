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
  assert.match(handler, /if \(user\?\.id !== ownerId\) return/);
});
