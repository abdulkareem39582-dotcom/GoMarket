import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227110000_search_public_listings_title_relevance.sql", import.meta.url),
  "utf8",
);

test("public search ranks title relevance globally before applying page limits", () => {
  assert.ok(migration.includes("as search_rank"));
  assert.ok(migration.includes("from search_terms title_term"));
  assert.ok(migration.includes("f.search_rank end desc nulls last"));
  assert.ok(migration.includes("offset least(greatest(coalesce(p_offset, 0), 0), 100000)"));
  assert.ok(migration.includes("limit least(greatest(coalesce(p_limit, 24), 1), 100)"));
});

test("search ranking metadata is not exposed in listing JSON", () => {
  assert.ok(migration.includes("(pg_catalog.to_jsonb(f) - 'search_rank') as listing"));
});

test("explicit price sorts retain priority when a currency is selected", () => {
  assert.ok(migration.includes("case when p_sort = 'price-low'"));
  assert.ok(migration.includes("case when p_sort = 'price-high'"));
  assert.ok(migration.includes("p_currency is null or p_currency = 'All' or p_sort not in ('price-low', 'price-high')"));
});
