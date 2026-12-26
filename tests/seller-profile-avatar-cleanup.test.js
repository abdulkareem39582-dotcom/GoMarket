import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const profile = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");

test("seller profile tracks newly uploaded avatar objects for safe cleanup", () => {
  assert.match(profile, /cleanupUploadedListingPhotos, getListingStoragePath/);
  assert.match(profile, /let uploadedAvatarPath = null/);
  assert.match(profile, /uploadedAvatarPath = path/);
});

test("a replaced avatar is cleaned only after the profile update succeeds", () => {
  const saveStart = profile.indexOf("async function saveProfile(event)");
  const saveEnd = profile.indexOf("const profileCompletionItems", saveStart);
  assert.ok(saveStart >= 0 && saveEnd > saveStart);
  const handler = profile.slice(saveStart, saveEnd);
  const updateIndex = handler.indexOf('supabase.from("profiles")');
  const successIndex = handler.indexOf('setMessage(t("Your seller profile has been saved."))');
  const oldCleanupIndex = handler.indexOf("uploadedPaths: [previousAvatarPath]");
  assert.ok(updateIndex >= 0 && successIndex > updateIndex);
  assert.ok(oldCleanupIndex > successIndex);
  assert.match(handler, /previousAvatarPath !== nextAvatarPath/);
});

test("failed profile saves attempt guarded cleanup of the newly uploaded avatar", () => {
  const saveStart = profile.indexOf("async function saveProfile(event)");
  const saveEnd = profile.indexOf("const profileCompletionItems", saveStart);
  const handler = profile.slice(saveStart, saveEnd);
  const catchIndex = handler.indexOf("} catch (error) {");
  const cleanupIndex = handler.indexOf("uploadedPaths: [uploadedAvatarPath]");
  assert.ok(catchIndex >= 0 && cleanupIndex > catchIndex);
  assert.match(handler, /if \(uploadedAvatarPath\)/);
  assert.match(handler, /cleanupUploadedListingPhotos\(\{ supabase, uploadedPaths: \[uploadedAvatarPath\] \}\)/);
});
