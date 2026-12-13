import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("public listing feed requests bounded database pages with an exact count", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /select\("\*",\s*\{\s*count:\s*"exact"\s*\}\)/);
  assert.match(source, /\.range\(offset, offset \+ LISTING_PAGE_SIZE - 1\)/);
  assert.match(source, /const LISTING_PAGE_SIZE = 24/);
  assert.match(source, /\.eq\("status", "active"\)/);
  assert.match(source, /expires_at\.is\.null,expires_at\.gt/);
});

test("listing pagination applies supported filters in the database and ignores stale requests", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const filter of ['.eq("category", selectedCategory)', '.ilike("city", `${filterCity}%`)', '.eq("condition", filterCondition)', '.eq("currency", filterCurrency)', '.gte("price", Number(minPrice))', '.lte("price", Number(maxPrice))']) {
    assert.ok(source.includes(filter), `missing server-side filter: ${filter}`);
  }
  assert.match(source, /requestId !== listingRequestId\.current/);
  assert.match(source, /setListings\(\(current\) => \{/);
  assert.match(source, /Load more listings/);
});
