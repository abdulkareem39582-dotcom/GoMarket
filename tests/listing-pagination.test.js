import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("public listing feed uses bounded RPC pages and exact totals", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /rpc\("search_public_listings(?:_v2)?"/);
  assert.match(source, /p_offset:\s*offset/);
  assert.match(source, /p_limit:\s*LISTING_PAGE_SIZE/);
  assert.match(source, /const LISTING_PAGE_SIZE = 24/);
  assert.match(source, /setTotalListingCount\(count\)/);
  assert.match(source, /setHasMoreListings\(offset \+ activePage\.length < count\)/);
});

test("listing search and stable filters are sent to the database before pagination", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const argument of ["p_search:", "p_category:", "p_city:", "p_condition:", "p_currency:", "p_min_price:", "p_max_price:", "p_sort:"]) {
    assert.ok(source.includes(argument), `missing search RPC argument: ${argument}`);
  }
  assert.match(source, /requestId !== listingRequestId\.current/);
  assert.match(source, /setListings\(\(current\) => \{/);
  assert.match(source, /Load more listings/);
  assert.match(source, /\[selectedCategory, filterCity, filterCondition, filterCurrency, minPrice, maxPrice, sortBy, debouncedSearch, detailFilters\]/);
});

test("keyword input is bounded and debounced before requesting a new database page", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /setTimeout\(\(\) => setDebouncedSearch\(search\.trim\(\)\.slice\(0, 256\)\), 250\)/);
  assert.match(source, /p_search:\s*debouncedSearch \|\| null/);
  assert.match(source, /const filteredListings = useMemo\(\(\) => \{/);
  assert.match(source, /Search, category filters, sorting, and pagination are applied by the database RPC/);
  assert.doesNotMatch(source, /const term = debouncedSearch\.trim\(\)/);
});


test("search relevance is preserved within each database page without re-filtering its membership", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /getListingSearchScore\(right, term\) - getListingSearchScore\(left, term\)/);
  assert.match(source, /if \(!term \|\| sortBy !== "newest"\) return visible/);
  assert.match(source, /return \[\.\.\.visible\]\.sort/);
  assert.doesNotMatch(source, /matchesCategoryFilters\(item, detailFilters/);
});
