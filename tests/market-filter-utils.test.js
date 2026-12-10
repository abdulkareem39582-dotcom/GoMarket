import test from "node:test";
import assert from "node:assert/strict";
import { matchesPriceFilters } from "../src/lib/market-filter-utils.js";

test("price filters do not compare mixed currencies when All currencies is selected", () => {
  assert.equal(matchesPriceFilters({ price: 100, currency: "GEL" }, { currency: "All" }), true);
  assert.equal(matchesPriceFilters({ price: 100, currency: "GEL" }, { currency: "All", minPrice: "50" }), false);
});

test("price filters require the selected currency to match the listing", () => {
  assert.equal(matchesPriceFilters({ price: 100, currency: "GEL" }, { currency: "USD" }), false);
  assert.equal(matchesPriceFilters({ price: 100 }, { currency: "GEL" }), true);
});

test("price filters apply inclusive minimum and maximum bounds", () => {
  const listing = { price: 250, currency: "GEL" };
  assert.equal(matchesPriceFilters(listing, { currency: "GEL", minPrice: "250" }), true);
  assert.equal(matchesPriceFilters(listing, { currency: "GEL", maxPrice: "250" }), true);
  assert.equal(matchesPriceFilters(listing, { currency: "GEL", minPrice: "251" }), false);
  assert.equal(matchesPriceFilters(listing, { currency: "GEL", maxPrice: "249" }), false);
});

test("price filters reject non-numeric listing prices", () => {
  assert.equal(matchesPriceFilters({ price: null, currency: "GEL" }, { currency: "GEL", minPrice: "1" }), false);
});
