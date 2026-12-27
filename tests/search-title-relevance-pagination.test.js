import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227110000_search_public_listings_title_relevance.sql", import.meta.url),
  "utf8",
);

test("public search ranks title relevance globally before applying page limits", () => {
  assert.match(migration, /as search_rank/i);
  assert.match(migration, /p_search is not null and p_sort not in \('price-low', 'price-high'\) then f\.search_rank end desc/i);
  assert.match(migration, /offset least\(greatest\(coalesce\(p_offset, 0\), 0\), 100000\)[\s\S]*limit least\(greatest\(coalesce\(p_limit, 24\), 1\), 100\)/i);
});

test("search ranking metadata is not exposed in listing JSON", () => {
  assert.match(migration, /to_jsonb\(f\) - 'search_rank' as listing/i);
});

test("explicit price sorts retain priority over search relevance", () => {
  const priceLow = migration.indexOf("case when p_sort = 'price-low'");
  const priceHigh = migration.indexOf("case when p_sort = 'price-high'");
  const relevance = migration.indexOf("f.search_rank end desc");
  assert.ok(priceLow >= 0 && priceHigh > priceLow && relevance > priceHigh);
});
