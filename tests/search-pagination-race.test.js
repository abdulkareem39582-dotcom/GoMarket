import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing pagination synchronously locks each page request", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const loadMoreRequestRef = useRef\(null\)/);
  const start = source.indexOf("async function loadMoreListings()");
  const end = source.indexOf("\n  useEffect(", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /if \(loadMoreRequestRef\.current === requestId\) return/);
  assert.match(handler, /loadMoreRequestRef\.current = requestId/);
  assert.match(handler, /finally \{[\s\S]*if \(loadMoreRequestRef\.current === requestId\) loadMoreRequestRef\.current = null/);
});

test("changing search filters invalidates the previous pagination lock", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = source.indexOf("useEffect(() => {\n    const requestId = ++listingRequestId.current;");
  assert.ok(start >= 0);
  const effect = source.slice(start, source.indexOf("\n  }, [selectedCategory", start));
  assert.match(effect, /loadMoreRequestRef\.current = null/);
});


test("listing pagination advances by raw database rows, not client-visible rows", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /const listingNextOffsetRef = useRef\\(0\\)/);
  assert.match(source, /listingNextOffsetRef\\.current = offset \\+ page\\.length/);
  assert.match(source, /setHasMoreListings\\(listingNextOffsetRef\\.current < count\\)/);
  assert.match(source, /listingNextOffsetRef\\.current = 0/);
  assert.match(source, /requestListingPage\\(listingNextOffsetRef\\.current, true, requestId\\)/);
  assert.doesNotMatch(source, /setHasMoreListings\\(offset \\+ activePage\\.length < count\\)/);
  assert.doesNotMatch(source, /requestListingPage\\(listings\\.length, true, requestId\\)/);
});
