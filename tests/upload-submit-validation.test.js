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
