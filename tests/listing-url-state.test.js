import test from "node:test";
import assert from "node:assert/strict";
import { parseListingFiltersFromUrl, serializeListingFiltersToSearch } from "../src/lib/listing-url-state.js";

test("serializes supported search filters into a stable shareable URL", () => {
  const query = serializeListingFiltersToSearch({
    search: "  iPhone 18 ",
    selectedCategory: "Electronics",
    filterCity: "Batumi",
    filterCondition: "Used",
    filterCurrency: "GEL",
    minPrice: "100",
    maxPrice: "250.00",
    sortBy: "price-low"
  });
  assert.equal(query, "?q=iPhone+18&category=Electronics&city=Batumi&condition=Used&currency=GEL&min=100&max=250&sort=price-low");
  assert.deepEqual(parseListingFiltersFromUrl(query), {
    search: "iPhone 18",
    selectedCategory: "Electronics",
    filterCity: "Batumi",
    filterCondition: "Used",
    filterCurrency: "GEL",
    minPrice: "100",
    maxPrice: "250",
    sortBy: "price-low",
    detailFilters: {}
  });
});

test("omits defaults and ignores unsupported or malformed values", () => {
  assert.equal(serializeListingFiltersToSearch({}), "");
  const parsed = parseListingFiltersFromUrl("?q=" + "x".repeat(300) + "&category=Unknown&city=Paris&condition=Broken&currency=EUR&min=-1&max=abc&sort=random&details=%7Bbad");
  assert.equal(parsed.search.length, 256);
  assert.equal(parsed.selectedCategory, "All");
  assert.equal(parsed.filterCity, "All");
  assert.equal(parsed.filterCondition, "All");
  assert.equal(parsed.filterCurrency, "All");
  assert.equal(parsed.minPrice, "");
  assert.equal(parsed.maxPrice, "");
  assert.equal(parsed.sortBy, "newest");
  assert.deepEqual(parsed.detailFilters, {});
});

test("category-specific filters are restricted to known fields and valid options", () => {
  const query = serializeListingFiltersToSearch({
    selectedCategory: "Vehicles",
    detailFilters: {
      vehicleType: "Car",
      fuelType: "Hybrid",
      steeringWheel: "Right",
      make: "Toyota",
      unknownField: "ignore",
      transmission: "Spaceship"
    }
  });
  const parsed = parseListingFiltersFromUrl(query);
  assert.deepEqual(parsed.detailFilters, {
    vehicleType: "Car",
    fuelType: "Hybrid",
    steeringWheel: "Right",
    make: "Toyota"
  });
});

test("job salary detail filters and real-estate fields survive URL round trips", () => {
  const jobs = parseListingFiltersFromUrl(serializeListingFiltersToSearch({
    selectedCategory: "Jobs",
    detailFilters: { employmentType: "Full-time", workMode: "Remote", minSalary: "1200", maxSalary: "3000", salaryCurrency: "GEL" }
  }));
  assert.deepEqual(jobs.detailFilters, { employmentType: "Full-time", workMode: "Remote", salaryCurrency: "GEL", minSalary: "1200", maxSalary: "3000" });
  const property = parseListingFiltersFromUrl(serializeListingFiltersToSearch({
    selectedCategory: "Real Estate",
    detailFilters: { listingType: "For rent", propertyType: "Apartment", bedrooms: "2", minArea: "45", district: "Old Batumi" }
  }));
  assert.deepEqual(property.detailFilters, { listingType: "For rent", propertyType: "Apartment", bedrooms: "2", minArea: "45", district: "Old Batumi" });
});
