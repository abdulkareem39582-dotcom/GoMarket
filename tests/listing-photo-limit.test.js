import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261219011941_enforce_five_listing_photos.sql", import.meta.url),
  "utf8",
);
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("database enforces the five-photo maximum for every listing write", () => {
  assert.match(migration, /check \(coalesce\(cardinality\(photo_urls\), 0\) <= 5\)/i);
  assert.match(migration, /validate constraint listings_photo_count_max/i);
});

test("listing form enforces five total new and retained photos", () => {
  assert.match(app, /selectedPhotos\.length \+ keptPhotoUrls\.length > 5/);
  assert.match(app, /5 - \(editingListing \? remainingEditPhotos\.length : 0\)/);
});
