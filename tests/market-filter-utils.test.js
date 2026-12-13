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

import { matchesCategoryDetails } from "../src/lib/market-filter-utils.js";

test("real estate filters match property type, offer type, and bedrooms", () => {
  const listing = { details: { propertyType: "Apartment", listingType: "For rent", bedrooms: "2" } };
  assert.equal(matchesCategoryDetails(listing, "Real Estate", { propertyType: "Apartment", listingType: "For rent", bedrooms: "2" }), true);
  assert.equal(matchesCategoryDetails(listing, "Real Estate", { propertyType: "House" }), false);
});

test("job filters match employment type, work arrangement, and experience", () => {
  const listing = { details: { employmentType: "Full-time", workMode: "Remote", experience: "1–3 years" } };
  assert.equal(matchesCategoryDetails(listing, "Jobs", { employmentType: "Full-time", workMode: "Remote" }), true);
  assert.equal(matchesCategoryDetails(listing, "Jobs", { workMode: "On-site" }), false);
});

test("category detail filters do not affect unrelated categories", () => {
  assert.equal(matchesCategoryDetails({ details: {} }, "Electronics", { propertyType: "House" }), true);
});


test("job price filters use overlapping salary ranges, including one-sided salaries", () => {
  const job = { category: "Jobs", currency: "USD", details: { salaryMin: "1800", salaryMax: "2600" } };
  assert.equal(matchesPriceFilters(job, { currency: "USD", minPrice: "2000", maxPrice: "3000" }), true);
  assert.equal(matchesPriceFilters(job, { currency: "USD", minPrice: "2700" }), false);
  assert.equal(matchesPriceFilters({ category: "Jobs", currency: "USD", details: { salaryMin: "1800" } }, { currency: "USD", minPrice: "2000" }), true);
  assert.equal(matchesPriceFilters({ category: "Jobs", currency: "USD", details: { salaryMax: "2500" } }, { currency: "USD", maxPrice: "2000" }), true);
  assert.equal(matchesPriceFilters({ category: "Jobs", currency: "USD", details: {} }, { currency: "USD", minPrice: "1" }), false);
});
