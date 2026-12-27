import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing publish locks before duplicate lookup and releases on every exit", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const listingSubmitInFlight = useRef\(false\)/);
  const start = source.indexOf("function publishListing(event)");
  const end = source.indexOf("\n  async function startConversation", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  const lock = handler.indexOf("listingSubmitInFlight.current = true;");
  const duplicateLookup = handler.indexOf('.from("listings")');
  const loading = handler.indexOf("setSavingListing(true);");
  assert.ok(lock >= 0 && lock < duplicateLookup && lock < loading);
  assert.match(handler, /savingListing \|\| listingSubmitInFlight\.current/);
  assert.match(handler, /if \(possibleDuplicate && !window\.confirm[\s\S]*?listingSubmitInFlight\.current = false;[\s\S]*?setSavingListing\(false\)/);
  assert.match(handler, /finally \{[\s\S]*listingSubmitInFlight\.current = false;[\s\S]*setSavingListing\(false\)/);
});
