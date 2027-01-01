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

test("listing publish binds uploads and writes to the initiating account and ignores stale completion", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function publishListing(event)");
  const end = source.indexOf("\n  async function startConversation", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /const isCurrentOwner = \(\) => currentUserIdRef\.current === ownerId/);
  assert.match(handler, /\.eq\("user_id", ownerId\)/);
  assert.match(handler, /const path = `\$\{ownerId\}\//);
  assert.match(handler, /user_id: ownerId/);
  assert.match(handler, /if \(!isCurrentOwner\(\)\) throw staleAccountError\(\)/);
  const committed = handler.indexOf("if (!isCurrentOwner()) return;");
  const uiCommit = handler.indexOf("setListings((current)");
  assert.ok(committed >= 0 && uiCommit > committed);
  assert.match(handler, /if \(currentUserIdRef\.current === ownerId\) setNotice/);
  assert.match(handler, /if \(currentUserIdRef\.current === ownerId\) window\.setTimeout/);
});
