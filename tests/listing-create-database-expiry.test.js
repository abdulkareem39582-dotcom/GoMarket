import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("listing creation does not submit a client-controlled expiry timestamp", () => {
  const insertStart = appSource.indexOf('supabase.from("listings").insert({');
  assert.ok(insertStart >= 0, "listing insert path exists");
  const insertEnd = appSource.indexOf("})", insertStart);
  assert.ok(insertEnd > insertStart, "listing insert object is complete");
  const insertSource = appSource.slice(insertStart, insertEnd);
  assert.match(insertSource, /\.\.\.listingPayload/);
  assert.match(insertSource, /user_id:\s*user\.id/);
  assert.doesNotMatch(insertSource, /expires_at/);
});

test("listing expiry remains part of lifecycle updates and display", () => {
  assert.match(appSource, /expires_at/);
  assert.match(appSource, /expires_at:\s*new Date/);
});

test("the shared listing payload helper never adds a client-computed expiry", async () => {
  const helpers = await readFile(new URL("../src/lib/my-ads-utils.js", import.meta.url), "utf8");
  const start = helpers.indexOf("export function buildListingPayload(");
  const end = helpers.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "listing payload helper exists");
  const payloadBuilder = helpers.slice(start, end);
  assert.doesNotMatch(payloadBuilder, /expires_at/);
});
