import test from "node:test";
import assert from "node:assert/strict";
import {
  getListingSearchScore,
  getListingSearchIndex,
  matchesListingSearch,
  normalizeSearchText
} from "../src/lib/search-utils.js";

const phone = {
  id: "phone-1",
  title: "Samsung Galaxy S24 Ultra 256GB",
  city: "Batumi",
  category: "Electronics",
  condition: "Used",
  description: "Excellent condition, includes original box",
  details: {
    itemType: "Mobile phone",
    brand: "Samsung",
    model: "Galaxy S24 Ultra",
    storage: "256 GB",
    color: "Titanium Gray"
  }
};

test("search normalizes punctuation, case and Unicode text", () => {
  assert.equal(normalizeSearchText("  SAMSUNG-Galaxy S24! "), "samsung galaxy s24");
  assert.equal(normalizeSearchText("თბილისი, საქართველო"), "თბილისი საქართველო");
});

test("search finds brand, model and multi-word queries in any order", () => {
  assert.equal(matchesListingSearch(phone, "Samsung S24"), true);
  assert.equal(matchesListingSearch(phone, "s24 samsung"), true);
  assert.equal(matchesListingSearch(phone, "Galaxy Ultra"), true);
  assert.equal(matchesListingSearch(phone, "titanium gray"), true);
});

test("search supports partial words and model numbers without spaces", () => {
  assert.equal(matchesListingSearch(phone, "sams"), true);
  assert.equal(matchesListingSearch(phone, "GalaxyS24Ultra"), true);
  assert.equal(matchesListingSearch({
    title: "Apple iPhone 15 Pro",
    city: "Tbilisi",
    details: { brand: "Apple", model: "iPhone 15 Pro" }
  }, "iphone15pro"), true);
});

test("search includes city and nested real-estate and job details", () => {
  assert.equal(matchesListingSearch({ title: "Apartment for rent", city: "Batumi", details: { propertyType: "Apartment", district: "Old Batumi", amenities: ["Sea view"] } }, "old batumi"), true);
  assert.equal(matchesListingSearch({ title: "Frontend developer", city: "Tbilisi", details: { companyName: "Example", employmentType: "Full time", requirements: "React and TypeScript" } }, "typescript react"), true);
});

test("search ranks exact and title matches ahead of generic detail matches", () => {
  const titleMatch = { title: "Samsung Galaxy S24", details: { brand: "Samsung", model: "Galaxy S24" } };
  const detailMatch = { title: "Phone in great condition", details: { brand: "Samsung", model: "Galaxy S24" } };
  assert.ok(getListingSearchScore(titleMatch, "Samsung Galaxy S24") > getListingSearchScore(detailMatch, "Samsung Galaxy S24"));
});

test("search does not match unrelated listings and an empty query matches all", () => {
  assert.equal(matchesListingSearch(phone, "Toyota Prius"), false);
  assert.equal(matchesListingSearch(phone, ""), true);
});

test("search index excludes internal identifiers and timestamps", () => {
  const index = getListingSearchIndex({ title: "Camera", details: { serial: "Sony Alpha", user_id: "private-user-id", created_at: "2026-12-01" } });
  assert.match(index.text, /sony alpha/);
  assert.doesNotMatch(index.text, /private user id|2026 12 01/);
});
