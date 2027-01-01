import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("starting a listing conversation is locked per buyer and listing", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const conversationStartInFlightRef = useRef\(new Set\(\)\)/);
  const start = source.indexOf("async function startConversation(listing, starterMessage = \"\" )");
  const fallbackStart = start >= 0 ? start : source.indexOf("async function startConversation(listing, starterMessage = \"\")");
  const end = source.indexOf("\n  function openListingDetails", fallbackStart);
  assert.ok(fallbackStart >= 0 && end > fallbackStart);
  const handler = source.slice(fallbackStart, end);
  assert.match(handler, /const requestKey = `\$\{ownerId\}:\$\{listing\.id\}`/);
  assert.match(handler, /conversationStartInFlightRef\.current\.has\(requestKey\)/);
  assert.match(handler, /conversationStartInFlightRef\.current\.add\(requestKey\)/);
  assert.match(handler, /finally \{[\s\S]*conversationStartInFlightRef\.current\.delete\(requestKey\)/);
});

test("conversation creation recovers a concurrent unique-conflict and scopes every step to the initiating buyer", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function startConversation(listing, starterMessage = \"\")");
  const end = source.indexOf("\n  function openListingDetails", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /\.eq\("buyer_id", ownerId\)/);
  assert.match(handler, /buyer_id: ownerId/);
  assert.match(handler, /sender_id: ownerId/);
  assert.match(handler, /if \(createError \|\| !created\?\.id\)[\s\S]*const \{ data: recovered, error: recoveryError \}/);
  assert.match(handler, /currentUserIdRef\.current === ownerId/);
  assert.match(handler, /if \(!isCurrentOwner\(\)\) return;[\s\S]*closeListingDetails\(\)/);
});
