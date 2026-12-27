import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("listing creation does not submit a client-controlled expiry timestamp", () => {
  assert.match(appSource, /supabase\.from\("listings"\)\.insert\(\{\s*\.\.\.listingPayload,\s*user_id:\s*user\.id\s*\}\)/);
  assert.doesNotMatch(appSource, /expires_at\s*:/);
});

test("listing expiry remains displayed from the database record, not computed for insert", () => {
  assert.match(appSource, /expires_at/);
  assert.doesNotMatch(appSource, /expires_at\s*:\s*new Date/);
});
