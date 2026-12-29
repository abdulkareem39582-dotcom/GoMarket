import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing report requests are locked per account and listing", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /const submitInFlight = useRef\(new Set\(\)\)/);
  const start = source.indexOf("async function submit(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const submittedBy = user\?\.id/);
  assert.match(handler, /const listingId = listing\?\.id/);
  assert.match(handler, /submitInFlight\.current\.has\(lockKey\)/);
  assert.ok(handler.indexOf("submitInFlight.current.add(lockKey)") < handler.indexOf("await supabase"));
  assert.match(handler, /submitInFlight\.current\.delete\(lockKey\)/);
});

test("listing report responses cannot update a different signed-in account", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submit(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(source, /const currentUserIdRef = useRef\(user\?\.id \|\| null\)/);
  assert.match(source, /currentUserIdRef\.current = user\?\.id \|\| null/);
  assert.match(handler, /if \(currentUserIdRef\.current !== submittedBy\) return/);
  assert.match(handler, /if \(currentUserIdRef\.current === submittedBy\) setMessage/);
  assert.match(handler, /if \(currentUserIdRef\.current === submittedBy\) setLoading\(false\)/);
});

const authSource = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");

test("listing report form resets loading and feedback when the account changes", () => {
  assert.match(authSource, /useEffect\(\(\) => \{\s*setLoading\(false\);\s*setMessage\(""\);\s*\}, \[user\?\.id\]\)/);
});
