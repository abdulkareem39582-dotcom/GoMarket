import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing publish revalidates selected photo MIME types and sizes before lookup or upload", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function publishListing");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  const validation = handler.indexOf("const invalidPhoto");
  const duplicateLookup = handler.indexOf('from("listings")');
  const upload = handler.indexOf('.from("listing-photos")');
  assert.ok(validation >= 0 && validation < duplicateLookup && validation < upload);
  assert.match(handler, /file\.size <= 0 \|\| file\.size > 5 \* 1024 \* 1024/);
  assert.match(handler, /image\/jpeg/);
});

test("profile save revalidates avatar MIME types and sizes before upload", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function saveProfile");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  const validation = handler.indexOf("Invalid profile image");
  const upload = handler.indexOf('.from("listing-photos")');
  assert.ok(validation >= 0 && validation < upload);
  assert.match(handler, /avatarFile\.size <= 0 \|\| avatarFile\.size > 5 \* 1024 \* 1024/);
});

test("listing photo picker appends distinct files across selections and respects the five-photo limit", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf('className="listing-photo-input"');
  const end = source.indexOf('className="selected-photo-list"', start);
  const picker = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(picker, /5 - \(editingListing \? remainingEditPhotos\.length : 0\) - selectedPhotos\.length/);
  assert.match(picker, /const additionalPhotos = valid\.filter/);
  assert.match(picker, /setSelectedPhotos\(\(current\) => \[\.\.\.current, \.\.\.additionalPhotos\.slice\(0, slots\)\]\)/);
  assert.match(picker, /event\.target\.value = ""/);
});
